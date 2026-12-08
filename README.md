# LendLoop

Neighborhood tool lending. Neighbors list what they can spare, ask to borrow it for a few days, and n8n sends the notification and the overdue reminder.

I kept the product small on purpose: one board, two roles, two workflows. The rules that matter (who can change a listing, which loans can overlap, whether a webhook is genuine) are enforced on the server.

## Reviewer quickstart

About five minutes once you have a Clerk app and a Convex account.

1. `cp .env.example .env.local` and fill the Clerk and Convex values. Copy it to `.env` as well if you want Docker Compose to read the n8n values.
2. In the Clerk dashboard, open JWT templates and edit the template named `convex`. It has to include the role claim exactly like this, or everyone stays a member:

```json
{
  "aud": "convex",
  "name": "{{user.full_name}}",
  "email": "{{user.primary_email_address}}",
  "role": "{{user.public_metadata.role}}"
}
```

The Convex preset does not add `role` until you put that line in. To make a user an admin: Users → the person → Metadata → Public, set `{ "role": "admin" }`, then they sign out and sign in again so Clerk issues a new token. Omit the metadata, or set `"role": "member"`, for everyone else.

Sign-up and sign-in send people to `/board`. If a new Google account sits on `/sign-up/protect-check`, turn Bot protection off for the development instance: Clerk Dashboard → Configure → Attack protection → Bot sign-up protection. That check is worth having in production.

3. `npx convex dev`. In the Convex dashboard set `CLERK_JWT_ISSUER_DOMAIN` to your Clerk Frontend API URL (the issuer, like `https://your-app.clerk.accounts.dev`).
4. `npm run dev`, open the site, and sign in.
5. Optional demo data, after your user exists: `npx convex run seed:loadDemo '{"attachToClerkId":"user_..."}'`. Without the id it still fills the public board with fictional neighbors. Running it again replaces the previous demo rows. `npx convex run seed:resetDemo` removes only those demo rows.
6. Optional n8n: set `N8N_ENCRYPTION_KEY` and the two HMAC secrets, then `docker compose up -d`. Import the workflows as described in [n8n/README.md](n8n/README.md). Put the same secrets in Convex as `LENDLOOP_OUTBOUND_SECRET` and `LENDLOOP_INBOUND_SECRET`, and set `N8N_WEBHOOK_URL` to `http://localhost:5678/webhook/lendloop-request`.

`npm test`, `npm run lint`, `npm run typecheck`, and `npm run build` do not need live keys. CI uses obvious placeholders.

## Point this at your own Clerk and Convex

Nothing in the repo is tied to a particular Clerk application or Convex deployment. Use your own.

1. Copy `.env.example` to `.env.local`. That file is gitignored. Fill it with your Clerk publishable key, Clerk secret, Convex URL, and `CONVEX_DEPLOYMENT`. A deploy key, if you use one for non-interactive `npx convex deploy`, stays in `.env.local` too.
2. In your Clerk app, add a JWT template named `convex` (the Convex preset is the right shape). The claims this app reads are `name`, `email`, and `role`.
3. Run `npx convex dev` so this repo's functions are pushed to your deployment. In the Convex dashboard, set `CLERK_JWT_ISSUER_DOMAIN` to your Clerk Frontend API URL.
4. Generate two different long random strings. Set `LENDLOOP_OUTBOUND_SECRET` and `LENDLOOP_INBOUND_SECRET` in the Convex dashboard, and put the same values in the n8n environment under those same names. Set `N8N_WEBHOOK_URL` once the request workflow is active.
5. Do not commit `.env.local`, `.env`, or any real key. `.env.example` stays placeholders.

## Architecture

```mermaid
flowchart LR
  browser[Neighbor browser]
  next[Next.js]
  clerk[Clerk]
  convex[Convex]
  n8n[n8n]

  browser --> next
  next --> clerk
  next --> convex
  convex -->|"signed webhook"| n8n
  n8n -->|"signed HTTP, daily"| convex
```

Next.js renders the board. Clerk authenticates the browser. Convex is the database and the only place that decides whether a mutation is allowed. n8n is a side effect: it is told the minimum it needs to notify someone, and it asks Convex which loans are overdue rather than trusting its own copy of the data.

A loan change commits in Convex first. A scheduled action then signs a flat payload and posts it to n8n. If n8n is down, the action retries twice and records a failure on the loan. The borrow itself does not roll back.

The daily workflow signs `{ nonce }`, posts to `/n8n/overdue-loans`, and writes each reminder to `/n8n/reminders`. Convex computes "today" in `LENDLOOP_TIMEZONE` (UTC if unset) and ignores a second reminder for the same loan and day.

## Environment

| Name | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | `.env.local` | Clerk |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL`, fallback redirects | `.env.local` | Clerk routes |
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local` | Convex client |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex | Clerk issuer for JWT verification |
| `N8N_WEBHOOK_URL` | Convex | Production webhook, `/webhook/lendloop-request` |
| `LENDLOOP_OUTBOUND_SECRET` | Convex and n8n | Convex signs, n8n verifies |
| `LENDLOOP_INBOUND_SECRET` | Convex and n8n | n8n signs, Convex verifies |
| `LENDLOOP_TIMEZONE` | Convex | IANA zone for "today". Default `UTC` |
| `CONVEX_SITE_URL` | n8n | `https://<deployment>.convex.site` |
| `N8N_ENCRYPTION_KEY` | n8n | n8n's own credential encryption |
| `N8N_HOST`, `N8N_PROTOCOL`, `WEBHOOK_URL` | n8n | Local webhook base URL |

Secrets are at least 16 characters. A missing or short secret fails closed: Convex will not call n8n, and n8n's calls get HTTP 503.

## Roles

I treat Clerk as the source of the admin/member role and Convex as the place that enforces it.

The role is `publicMetadata.role` on the Clerk user, delivered as a custom JWT claim through the template above. Every Convex query and mutation reads that claim from `ctx.auth.getUserIdentity()`. The `users` table mirrors the name, email, and role so the UI can render them, but a stale row is not what grants access. Changing metadata takes effect on the next token.

`trustedLender` is not a role. It is a badge an admin toggles, stored only in Convex. It does not unlock any mutation.

Members can create, edit, and delete their own listings, request tools, cancel their own pending requests, and approve, decline, or mark returned only on loans for tools they own. Admins can remove any listing, read every loan, and set the trusted badge. An admin cannot edit someone else's listing text, and cannot mark a loan returned unless they are the lender. I did not want "admin" to mean "can do every write."

Anonymous clients can call `tools.listPublic` only. The return validator is `{ name, category }`. Owner ids, descriptions, and emails are not in that function.

## Security and data minimization

Threats I actually designed for:

- A signed-in member calling another person's mutation by guessing an id. Every write loads the row and checks lender, borrower, or owner against the authenticated user.
- A forged or replayed webhook. Both directions use HMAC-SHA256 over `timestamp + "." + canonical fields`, with keys sorted and values encoded so JSON key order does not matter. The timestamp has to be within five minutes. Convex also stores the nonce and rejects a repeat inside that window. The idempotency key for a reminder is computed on the server as `loanId:day`, and the day has to be Convex's today, so a captured write cannot backfill history.
- A notification that carries the whole user record. Outbound events are flat strings: event, loan id, tool name, one recipient email, the other person's first name, status, and the two dates. Overdue reads return the borrower's email and first name, the tool name, the due date, and the key n8n must echo. No lender email, no description, no Clerk id.
- Secrets in git. Workflow JSON references `$env`. Compose allows only the `crypto` builtin in the Code node. Real values stay in env and in n8n's own encryption key.
- Silent failure. Convex retries a notification twice, then writes `dispatch_failed` on the loan. n8n HTTP nodes retry three times. The error workflow signs a short message back to Convex, and the execution stays visible in n8n even if that write fails. The error workflow does not point at itself.

Listing text is length-checked. There is a cap of 50 active listings and 20 open requests per person. That is a brake, not a rate limiter. React escapes rendered text. Security headers on the Next response are `nosniff`, a referrer policy, and `X-Frame-Options: DENY`.

Approved loans for the same tool cannot overlap, including the shared endpoint day. A new approval declines other pending requests that overlap it. A tool with an outstanding approved loan cannot be removed. Dates are real calendar days, end on or after start, not in the past, and at most 90 days. A loan is overdue only after its end date.

## n8n

See [n8n/README.md](n8n/README.md) for import steps. I pinned `n8nio/n8n:1.123.104` because that line still runs Code nodes with `$env` and `require("crypto")` in a way I can pin down. The image tag is a version, not `latest`.

Convex schedules the notification. n8n owns the daily clock. I would rather have one scheduler for reminders than have both sides decide a loan is overdue.

## Tests

`npm test` runs unit tests for dates, HMAC (including an expired timestamp), and text limits, plus Convex tests for:

- the public list shape
- members blocked from other people's listings and requests
- admin remove, trusted-lender, and the refusal to edit someone else's copy
- overlap, inclusive endpoints, and date validation
- idempotent reminder write-back and nonce replay
- outbound signatures that verify with the same helper n8n uses
- a recorded failure when the last notification attempt throws

The workflow test checks that HTTP nodes retry and that the exported JSON embeds the HMAC source without a literal secret.

## Requirements checklist

| Requirement | Where |
| --- | --- |
| Public read-only list, name and category only | `convex/tools.ts` `listPublic`, `src/app/page.tsx` |
| Sign in with Clerk | `src/components/shell.tsx`, `src/middleware.ts` |
| List, request, approve or decline, mark returned | `convex/tools.ts`, `convex/loans.ts`, `src/components/` |
| Category filter, my listings, my requests, incoming | `src/app/(main)/` |
| Admin remove, all loans, trusted lender | `convex/admin.ts`, `src/components/admin-panel.tsx` |
| RBAC inside Convex | `convex/lib/auth.ts` |
| Request webhook and daily overdue workflow | `n8n/workflows/` |
| HMAC, timestamp, nonce, idempotent write-back | `shared/hmac.ts`, `convex/http.ts`, `convex/automation.ts` |
| Retries and an error workflow | `convex/notifications.ts`, `n8n/workflows/error-handler.json` |
| Activity on a loan | `automationEvents`, shown on request cards |
| Docker Compose and env example | `docker-compose.yml`, `.env.example` |
| Tests, lint, typecheck | `convex/*.test.ts`, `shared/*.test.ts`, CI |

## Trade-offs

- Signed-in neighbors see a display name and the trusted badge. The public list does not. A lending board that hides the lender from the borrower is not usable, and email stays off the board.
- I soft-delete listings (`active: false`) so loan history still resolves.
- Reminder idempotency is a lookup-then-insert. Convex retries conflicting mutations, which is enough at this size. It is not a unique constraint.
- "Today" defaults to UTC so the server and n8n agree without a neighborhood setting. Set `LENDLOOP_TIMEZONE` if the board is local.
- The notification in n8n is a logged mock. Wiring SMTP is a credential in the n8n UI, not a secret in the export.
- Queries that build the board read the active tools and the approved loans and join them in memory. That is the right shape for a block, not for a city.

## What I would change for production

- Put n8n and the Convex HTTP routes on a private network, and add mTLS in front of the shared secret.
- Rotate the two HMAC secrets independently, from a secret manager, with a short overlap window. Separate dev and prod.
- Page a person from the error workflow. Writing a row is necessary and not sufficient when nobody is looking.
- Delete old nonces on a schedule. The table only needs the replay window.
- Index loans by `endDate` instead of scanning approved rows once the board is larger than a neighborhood.
- Store the timezone on a settings document, not one env var for the whole deployment.
- Subscribe to Clerk's user webhook so a deleted account and an email change do not wait for the next session.
- Rate-limit creates by user, not only with a hard cap.
- Add an audit record that includes the admin's id for removes and trusted toggles. I store a short summary today. I would not store the raw webhook body.
- Serve tool photos from Convex storage with the same ownership checks as the listing.
- Replace the mock notification with a provider that can report bounces, and keep the payload as small as it is now.

## Verification log

What I actually ran:

- `npm run lint`, `npm run typecheck`, `npm test` (authorization, date rules, HMAC including expired timestamps, idempotent reminder write-back, seed reset), and `npm run build`.
- Pushed the Convex functions to the dev deployment and ran `seed:loadDemo`. The public query returned six tools, name and category only.
- Browser pass on the Vercel deploy: Google sign-in, category filter, list a tool, request, incoming, and delete with confirmation. Sign-up can stall on Clerk's bot check until that protection is turned off for the dev instance.
- n8n from `docker-compose.yml`, image `n8nio/n8n:1.123.104`, with `LENDLOOP_OUTBOUND_SECRET` and `LENDLOOP_INBOUND_SECRET` set to the same values as Convex. `N8N_WEBHOOK_URL` is still unset on Convex: this machine is not a public webhook target, so Convex does not call n8n. I called n8n locally instead.
- Request webhook `POST /webhook/lendloop-request`: a correctly signed body returned 200 `{ "ok": true }`; a bad signature returned 401 `bad_signature`; a timestamp ten minutes old returned 401 `timestamp_out_of_range`.
- Overdue workflow against the live Convex HTTP endpoint: the first run wrote one reminder for the overdue camp stove loan and the loan activity gained "Reminder sent". The second run did not add another reminder row.
- A workflow that throws on purpose invoked LendLoop Error Handler, which wrote a `workflow_error` row back to Convex. In n8n 1.123 the error workflow's startup log says it has no trigger node; it still runs when another workflow fails. Link it in the workflow settings after import, as `n8n/README.md` says.

On this VM the Docker bridge could not open outbound connections, so the container was started with host networking for the test. The compose file is unchanged and is what you should use on a normal machine.

## Scripts

```bash
npm run dev
npm test
npm run lint
npm run typecheck
npm run build
npm run seed
npm run n8n:build
```
