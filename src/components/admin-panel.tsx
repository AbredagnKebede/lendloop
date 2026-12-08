"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { CATEGORY_LABELS } from "@shared/categories";
import { formatAgo } from "@shared/dates";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { ConfirmDialog, EmptyState, LoadingBlock, StatusBadge, TrustedBadge, useBusy } from "./feedback";

export function AdminPanel() {
  const me = useQuery(api.users.me);
  const overview = useQuery(api.admin.overview, me?.role === "admin" && me.ready ? {} : "skip");
  const remove = useMutation(api.tools.remove);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const { pending, run } = useBusy();
  const [removing, setRemoving] = useState<{ id: Id<"tools">; name: string } | null>(null);

  if (me == null) return <LoadingBlock label="Loading admin" />;
  if (!me.ready) return <LoadingBlock label="Setting up your profile" />;
  if (me.role !== "admin") {
    return (
      <EmptyState
        title="Admins only"
        body="Set role to admin in your Clerk public metadata, then sign in again so the convex JWT picks it up."
      />
    );
  }
  if (overview === undefined) return <LoadingBlock label="Loading the neighborhood" />;

  return (
    <div className="space-y-10">
      <div>
        <h1 className="font-serif text-4xl">Admin</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-mist">
          Remove a listing, review every loan, or mark a neighbor as a trusted lender. These actions are checked again inside Convex.
        </p>
      </div>

      <section aria-labelledby="lenders">
        <h2 id="lenders" className="font-serif text-2xl">
          Lenders
        </h2>
        <ul className="mt-4 grid gap-3">
          {overview.lenders.map((lender) => (
            <li key={lender.id} className="card flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">
                  {lender.name}{" "}
                  {lender.trustedLender ? <TrustedBadge /> : null}
                </p>
                <p className="text-sm text-mist">
                  {lender.email || "No email on file"} · {lender.listingCount} active listing
                  {lender.listingCount === 1 ? "" : "s"}
                </p>
              </div>
              <button
                type="button"
                className="btn-ghost"
                aria-pressed={lender.trustedLender}
                disabled={pending !== null}
                onClick={() =>
                  void run(`trust-${lender.id}`, async () => {
                    await setTrusted({ userId: lender.id, trusted: !lender.trustedLender });
                  }, lender.trustedLender ? "Trusted badge removed." : "Marked as a trusted lender.")
                }
              >
                {lender.trustedLender ? "Remove trusted" : "Mark trusted"}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="listings">
        <h2 id="listings" className="font-serif text-2xl">
          Listings
        </h2>
        {overview.listings.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No active listings" body="Removed listings stay out of the public catalog." />
          </div>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {overview.listings.map((listing) => (
              <li key={listing.id} className="card">
                <h3 className="font-serif text-xl">{listing.name}</h3>
                <p className="mt-1 text-sm text-mist">
                  {CATEGORY_LABELS[listing.category as keyof typeof CATEGORY_LABELS] ?? listing.category} · {listing.ownerName}
                </p>
                <button
                  type="button"
                  className="btn-danger mt-4"
                  onClick={() => setRemoving({ id: listing.id, name: listing.name })}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="loans">
        <h2 id="loans" className="font-serif text-2xl">
          Loans
        </h2>
        {overview.loans.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No loans yet" body="Requests show up here once neighbors start asking." />
          </div>
        ) : (
          <ul className="mt-4 grid gap-3">
            {overview.loans.map((loan) => (
              <li key={loan.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-xl">{loan.toolName}</h3>
                    <p className="mt-1 text-sm text-mist">
                      {loan.borrowerName} borrowing from {loan.lenderName} · {loan.startDate} to {loan.endDate}
                    </p>
                  </div>
                  <StatusBadge status={loan.overdue ? "overdue" : loan.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="activity">
        <h2 id="activity" className="font-serif text-2xl">
          Recent automation and admin activity
        </h2>
        {overview.activity.length === 0 ? (
          <p className="mt-3 text-sm text-mist">Nothing recorded yet.</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {overview.activity.map((event) => (
              <li key={event.id} className="rounded-xl bg-white px-4 py-3 text-sm">
                {event.summary}
                <span className="text-mist"> · {formatAgo(event.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={removing !== null}
        title={`Remove ${removing?.name ?? "this listing"}?`}
        body="This hides the listing from the board. An approved loan still has to be returned first."
        confirmLabel="Remove listing"
        pending={pending === "admin-remove"}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (!removing) return;
          void run("admin-remove", async () => {
            await remove({ toolId: removing.id });
            setRemoving(null);
          }, "Listing removed.");
        }}
      />
    </div>
  );
}
