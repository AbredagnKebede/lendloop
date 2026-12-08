"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@shared/categories";
import { formatAgo } from "@shared/dates";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  ConfirmDialog,
  EmptyState,
  LoadingBlock,
  StatusBadge,
  TrustedBadge,
  useBusy,
} from "./feedback";
import { ToolFormDialog } from "./forms";

const hiddenFromMembers = new Set([
  "notification_skipped",
  "dispatch_failed",
  "workflow_error",
]);

function activityLine(event: { kind: string; summary: string; createdAt: number }) {
  if (hiddenFromMembers.has(event.kind)) return null;
  if (event.kind === "reminder_sent") return `Reminder sent ${formatAgo(event.createdAt)}`;
  return `${event.summary.replace(/\.$/, "")} · ${formatAgo(event.createdAt)}`;
}

function Activity({
  events,
}: {
  events: { id: Id<"automationEvents">; kind: string; summary: string; createdAt: number }[];
}) {
  const lines = events
    .map((event) => ({ id: event.id, text: activityLine(event) }))
    .filter((line): line is { id: Id<"automationEvents">; text: string } => line.text !== null);
  if (lines.length === 0) {
    return <p className="text-sm text-mist">No updates yet.</p>;
  }
  return (
    <ul className="mt-3 space-y-1 text-sm text-mist">
      {lines.map((line) => (
        <li key={line.id}>{line.text}</li>
      ))}
    </ul>
  );
}

export function Listings() {
  const me = useQuery(api.users.me);
  const tools = useQuery(api.tools.myListings, me?.ready ? {} : "skip");
  const remove = useMutation(api.tools.remove);
  const { pending, run } = useBusy();
  const [editing, setEditing] = useState<Id<"tools"> | null>(null);
  const [removing, setRemoving] = useState<{ id: Id<"tools">; name: string } | null>(null);
  const current = tools?.find((tool) => tool.id === editing);

  if (me == null || !me.ready || tools === undefined) {
    return <LoadingBlock label={me && !me.ready ? "Setting up your profile" : "Loading your listings"} />;
  }

  return (
    <div>
      <h1 className="font-serif text-4xl">My listings</h1>
      <p className="mt-2 text-sm text-mist">Edit or remove tools you have offered. Active loans have to be returned first.</p>
      <div className="mt-6">
        {tools.length === 0 ? (
          <EmptyState title="You have not listed a tool" body="Add one from the board when you have something to lend." />
        ) : (
          <ul className="grid gap-3">
            {tools.map((tool) => (
              <li key={tool.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-2xl">{tool.name}</h2>
                    <p className="mt-1 text-sm text-mist">
                      {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
                      {tool.pendingCount > 0 ? ` · ${tool.pendingCount} waiting` : ""}
                    </p>
                  </div>
                  <StatusBadge status={tool.availability} />
                </div>
                <p className="mt-3 text-sm leading-6">{tool.description}</p>
                {tool.trustedLender ? (
                  <p className="mt-3">
                    <TrustedBadge />
                  </p>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className="btn-ghost" onClick={() => setEditing(tool.id)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn-danger"
                    onClick={() => setRemoving({ id: tool.id, name: tool.name })}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {current ? (
        <ToolFormDialog
          open
          toolId={current.id}
          initial={current}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        title={`Remove ${removing?.name ?? "this listing"}?`}
        body="Pending requests are declined. This does not delete past loans."
        confirmLabel="Remove listing"
        pending={pending === "remove"}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (!removing) return;
          void run("remove", async () => {
            await remove({ toolId: removing.id });
            setRemoving(null);
          }, "Listing removed.");
        }}
      />
    </div>
  );
}

export function MyRequests() {
  const me = useQuery(api.users.me);
  const loans = useQuery(api.loans.myRequests, me?.ready ? {} : "skip");
  const cancel = useMutation(api.loans.cancel);
  const { pending, run } = useBusy();
  const [cancelId, setCancelId] = useState<Id<"loans"> | null>(null);

  if (me == null || !me.ready || loans === undefined) {
    return <LoadingBlock label={me && !me.ready ? "Setting up your profile" : "Loading your requests"} />;
  }

  return (
    <div>
      <h1 className="font-serif text-4xl">My requests</h1>
      <p className="mt-2 text-sm text-mist">Loans you have asked for, and a note when a reminder goes out.</p>
      <div className="mt-6">
        {loans.length === 0 ? (
          <EmptyState title="No requests yet" body="Find a tool on the board and ask for the days you need it." />
        ) : (
          <ul className="grid gap-3">
            {loans.map((loan) => (
              <li key={loan.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-2xl">{loan.toolName}</h2>
                    <p className="mt-1 text-sm text-mist">
                      {CATEGORY_LABELS[loan.category]} · {loan.startDate} to {loan.endDate} · from {loan.lenderName}
                    </p>
                    {loan.overdue ? (
                      <p className="mt-2 text-sm font-medium text-clay">
                        Overdue by {loan.daysOverdue} day{loan.daysOverdue === 1 ? "" : "s"}
                      </p>
                    ) : null}
                  </div>
                  <StatusBadge status={loan.overdue ? "overdue" : loan.status} />
                </div>
                <Activity events={loan.activity} />
                {loan.status === "pending" ? (
                  <button type="button" className="btn-ghost mt-4" onClick={() => setCancelId(loan.id)}>
                    Cancel request
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmDialog
        open={cancelId !== null}
        title="Cancel this request?"
        body="The lender is told that you no longer need the tool."
        confirmLabel="Cancel request"
        pending={pending === "cancel"}
        onClose={() => setCancelId(null)}
        onConfirm={() => {
          if (!cancelId) return;
          void run("cancel", async () => {
            await cancel({ loanId: cancelId });
            setCancelId(null);
          }, "Request cancelled.");
        }}
      />
    </div>
  );
}

export function Incoming() {
  const me = useQuery(api.users.me);
  const loans = useQuery(api.loans.incoming, me?.ready ? {} : "skip");
  const decide = useMutation(api.loans.decide);
  const markReturned = useMutation(api.loans.markReturned);
  const { pending, run } = useBusy();
  const [declineId, setDeclineId] = useState<Id<"loans"> | null>(null);
  const [returnId, setReturnId] = useState<Id<"loans"> | null>(null);

  if (me == null || !me.ready || loans === undefined) {
    return <LoadingBlock label={me && !me.ready ? "Setting up your profile" : "Loading incoming requests"} />;
  }

  return (
    <div>
      <h1 className="font-serif text-4xl">Incoming requests</h1>
      <p className="mt-2 text-sm text-mist">Approve or decline asks for your tools, then mark a loan returned when it comes home.</p>
      <div className="mt-6">
        {loans.length === 0 ? (
          <EmptyState title="No requests for your tools" body="When a neighbor asks, it shows up here." />
        ) : (
          <ul className="grid gap-3">
            {loans.map((loan) => (
              <li key={loan.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-2xl">{loan.toolName}</h2>
                    <p className="mt-1 text-sm text-mist">
                      {loan.borrowerName} · {loan.startDate} to {loan.endDate}
                    </p>
                    {loan.overdue ? (
                      <p className="mt-2 text-sm font-medium text-clay">
                        Overdue by {loan.daysOverdue} day{loan.daysOverdue === 1 ? "" : "s"}
                      </p>
                    ) : null}
                  </div>
                  <StatusBadge status={loan.overdue ? "overdue" : loan.status} />
                </div>
                <Activity events={loan.activity} />
                <div className="mt-4 flex flex-wrap gap-2">
                  {loan.status === "pending" ? (
                    <>
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={pending !== null}
                        onClick={() =>
                          void run(`approve-${loan.id}`, async () => {
                            await decide({ loanId: loan.id, decision: "approved" });
                          }, "Request approved.")
                        }
                      >
                        Approve
                      </button>
                      <button type="button" className="btn-ghost" onClick={() => setDeclineId(loan.id)}>
                        Decline
                      </button>
                    </>
                  ) : null}
                  {loan.status === "approved" ? (
                    <button type="button" className="btn-primary" onClick={() => setReturnId(loan.id)}>
                      Mark returned
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmDialog
        open={declineId !== null}
        title="Decline this request?"
        body="The borrower gets a short notification. You can still approve a different request."
        confirmLabel="Decline"
        pending={pending === "decline"}
        onClose={() => setDeclineId(null)}
        onConfirm={() => {
          if (!declineId) return;
          void run("decline", async () => {
            await decide({ loanId: declineId, decision: "declined" });
            setDeclineId(null);
          }, "Request declined.");
        }}
      />
      <ConfirmDialog
        open={returnId !== null}
        title="Mark this loan returned?"
        body="This closes the loan and tells the borrower."
        confirmLabel="Mark returned"
        pending={pending === "return"}
        onClose={() => setReturnId(null)}
        onConfirm={() => {
          if (!returnId) return;
          void run("return", async () => {
            await markReturned({ loanId: returnId });
            setReturnId(null);
          }, "Marked as returned.");
        }}
      />
    </div>
  );
}
