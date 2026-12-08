# n8n workflows

Three workflows live in `workflows/`. They contain no secrets. Signing uses `$env` expressions, and the code is the same canonical HMAC as `shared/hmac.ts`.

## Import

1. `docker compose up -d` from the repo root, with the variables in `.env.example` exported or copied to `.env`.
2. Open `http://localhost:5678` and create the local owner account.
3. Import, in this order:
   - `workflows/error-handler.json`
   - `workflows/request-notification.json`
   - `workflows/overdue-reminders.json`
4. On the request and overdue workflows, open the workflow settings (the three dots, then Settings) and set **Error workflow** to **LendLoop Error Handler**. Leave the error handler itself without an error workflow so a reporting failure cannot call itself.
5. Activate all three. The production webhook is `http://localhost:5678/webhook/lendloop-request`. Put that in the Convex env var `N8N_WEBHOOK_URL`. The test URL (`/webhook-test/...`) only works while the editor is listening.

`docker-compose.yml` sets `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` so Code nodes can read `$env`, and `NODE_FUNCTION_ALLOW_BUILTIN=crypto` so they can HMAC. No other builtin is allowed.

## What each workflow does

**LendLoop Request Notification.** Convex posts a signed, flat payload when a request is created or changes status. The Code node checks the timestamp (five minutes) and the HMAC, then logs a mock notification (`channel: "mock"`, recipient, tool, dates). A bad signature gets HTTP 401 so Convex does not retry it forever. A crash before the response goes to the error workflow.

**LendLoop Overdue Reminders.** A daily schedule (15:00 UTC) signs a one-field body `{ nonce }`, asks Convex which loans are overdue, logs one reminder per borrower, and writes the result back. Convex derives the idempotency key (`loanId:day`) and ignores a second write for the same day. Both HTTP nodes retry three times, five seconds apart.

**LendLoop Error Handler.** The Error Trigger truncates the workflow name and error message, signs that small body, and posts it to Convex `/n8n/failures`. That shows up on the admin activity list. The HTTP node retries. If signing env is missing, the execution stays red in n8n, which is the visible failure.

## Email

The mock log is enough to see the payload in the execution view. To send mail, add a Send Email node after **Log notification** or **Log reminder** and attach an SMTP credential you create in the n8n UI. Do not paste the password into the workflow JSON.

Regenerate the JSON after editing `n8n/src` with `npm run n8n:build`.
