/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { expect, test } from "vitest";
import { addDays, todayInTimeZone } from "../shared/dates";
import { api, internal } from "./_generated/api";
import schema from "./schema";

process.env.LENDLOOP_TIMEZONE = "UTC";

const modules = import.meta.glob("./**/*.*s");
const today = todayInTimeZone("UTC");

function makeTest() {
  return convexTest(schema, modules);
}

type Backend = ReturnType<typeof makeTest>;

function person(
  t: Backend,
  subject: string,
  role: "admin" | "member" = "member",
) {
  return t.withIdentity({
    subject,
    name: subject,
    email: `${subject}@example.com`,
    role,
  });
}

async function expectCode(promise: Promise<unknown>, code: string) {
  try {
    await promise;
    throw new Error(`Expected ${code}, but the call succeeded.`);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Expected ")) throw error;
    if (error instanceof ConvexError) {
      expect((error.data as { code: string }).code).toBe(code);
      return;
    }
    const data = (error as { data?: { code?: string } }).data;
    if (data?.code) {
      expect(data.code).toBe(code);
      return;
    }
    throw error;
  }
}

const listing = {
  name: "Cordless drill",
  category: "power_tools" as const,
  condition: "good" as const,
  description: "18V drill with a charger and a few bits.",
};

test("the public catalog exposes only name and category", async () => {
  const t = makeTest();
  await person(t, "ada").mutation(api.tools.create, listing);
  const tools = await t.query(api.tools.listPublic, {});
  expect(tools).toEqual([{ name: "Cordless drill", category: "power_tools" }]);
  expect(Object.keys(tools[0]).sort()).toEqual(["category", "name"]);
});

test("anonymous visitors cannot list or borrow, and members cannot touch someone else's tools", async () => {
  const t = makeTest();
  const ada = person(t, "ada");
  const ben = person(t, "ben");
  await expectCode(t.mutation(api.tools.create, listing), "UNAUTHENTICATED");
  const toolId = await ada.mutation(api.tools.create, listing);
  await expectCode(t.query(api.tools.listBoard, {}), "UNAUTHENTICATED");
  await expectCode(
    ben.mutation(api.tools.update, { toolId, ...listing, name: "Stolen drill" }),
    "FORBIDDEN",
  );
  await expectCode(ben.mutation(api.tools.remove, { toolId }), "FORBIDDEN");
  await ada.mutation(api.tools.update, { toolId, ...listing, name: "Ada's drill" });
  const mine = await ada.query(api.tools.myListings, {});
  expect(mine.map((tool) => tool.name)).toEqual(["Ada's drill"]);
});

test("an admin can remove another listing and mark a trusted lender, but cannot edit it", async () => {
  const t = makeTest();
  const ada = person(t, "ada");
  const admin = person(t, "admin", "admin");
  const toolId = await ada.mutation(api.tools.create, listing);
  await expectCode(ada.query(api.admin.overview, {}), "FORBIDDEN");
  await expectCode(
    ada.mutation(api.admin.setTrustedLender, {
      userId: (await ada.query(api.users.me, {}))!.id!,
      trusted: true,
    }),
    "FORBIDDEN",
  );
  await expectCode(
    admin.mutation(api.tools.update, { toolId, ...listing, name: "Renamed" }),
    "FORBIDDEN",
  );
  const adaId = (await ada.query(api.users.me, {}))!.id!;
  await admin.mutation(api.admin.setTrustedLender, { userId: adaId, trusted: true });
  expect((await ada.query(api.users.me, {}))!.trustedLender).toBe(true);
  await admin.mutation(api.tools.remove, { toolId });
  expect(await t.query(api.tools.listPublic, {})).toEqual([]);
  const overview = await admin.query(api.admin.overview, {});
  expect(overview.activity.some((event) => event.kind === "admin_audit")).toBe(true);
});

test("borrow requests enforce ownership, date rules, and overlap", async () => {
  const t = makeTest();
  const ada = person(t, "ada");
  const ben = person(t, "ben");
  const cho = person(t, "cho");
  const toolId = await ada.mutation(api.tools.create, listing);

  await expectCode(
    ada.mutation(api.loans.requestLoan, {
      toolId,
      startDate: today,
      endDate: addDays(today, 2),
    }),
    "FORBIDDEN",
  );
  await expectCode(
    ben.mutation(api.loans.requestLoan, {
      toolId,
      startDate: addDays(today, 3),
      endDate: addDays(today, 1),
    }),
    "end_before_start",
  );
  await expectCode(
    ben.mutation(api.loans.requestLoan, {
      toolId,
      startDate: addDays(today, -1),
      endDate: addDays(today, 1),
    }),
    "start_in_past",
  );
  await expectCode(
    ben.mutation(api.loans.requestLoan, {
      toolId,
      startDate: "2026-02-31",
      endDate: addDays(today, 1),
    }),
    "invalid_start",
  );
  await expectCode(
    ben.mutation(api.loans.requestLoan, {
      toolId,
      startDate: today,
      endDate: addDays(today, 91),
    }),
    "range_too_long",
  );

  const first = await ben.mutation(api.loans.requestLoan, {
    toolId,
    startDate: addDays(today, 1),
    endDate: addDays(today, 5),
  });
  const queued = await cho.mutation(api.loans.requestLoan, {
    toolId,
    startDate: addDays(today, 5),
    endDate: addDays(today, 7),
  });

  await expectCode(
    ben.mutation(api.loans.decide, { loanId: first, decision: "approved" }),
    "FORBIDDEN",
  );
  await expectCode(
    cho.mutation(api.loans.decide, { loanId: first, decision: "approved" }),
    "FORBIDDEN",
  );
  await ada.mutation(api.loans.decide, { loanId: first, decision: "approved" });
  const chos = await cho.query(api.loans.myRequests, {});
  expect(chos.find((loan) => loan.id === queued)?.status).toBe("declined");

  const overlapping = await cho.mutation(api.loans.requestLoan, {
    toolId,
    startDate: addDays(today, 4),
    endDate: addDays(today, 6),
  });
  await expectCode(
    ada.mutation(api.loans.decide, { loanId: overlapping, decision: "approved" }),
    "OVERLAP",
  );
  const later = await cho.mutation(api.loans.requestLoan, {
    toolId,
    startDate: addDays(today, 8),
    endDate: addDays(today, 9),
  });
  await ada.mutation(api.loans.decide, { loanId: later, decision: "approved" });
  await expectCode(
    ben.mutation(api.loans.markReturned, { loanId: first }),
    "FORBIDDEN",
  );
  await expectCode(
    person(t, "admin", "admin").mutation(api.loans.markReturned, { loanId: first }),
    "FORBIDDEN",
  );
  await ada.mutation(api.loans.markReturned, { loanId: first });
  const returned = await ben.query(api.loans.myRequests, {});
  expect(returned[0]?.status).toBe("returned");
});

test("a member can cancel only their own pending request", async () => {
  const t = makeTest();
  const ada = person(t, "ada");
  const ben = person(t, "ben");
  const toolId = await ada.mutation(api.tools.create, listing);
  const loanId = await ben.mutation(api.loans.requestLoan, {
    toolId,
    startDate: today,
    endDate: addDays(today, 2),
  });
  await expectCode(ada.mutation(api.loans.cancel, { loanId }), "FORBIDDEN");
  await ben.mutation(api.loans.cancel, { loanId });
  expect((await ben.query(api.loans.myRequests, {}))[0]?.status).toBe("cancelled");
  await expectCode(ben.mutation(api.loans.cancel, { loanId }), "CONFLICT");
});

test("reminder write-back is idempotent and rejects loans that are not overdue", async () => {
  const t = makeTest();
  const ada = person(t, "ada");
  const ben = person(t, "ben");
  const toolId = await ada.mutation(api.tools.create, listing);
  await ben.mutation(api.users.sync, {});
  const loanId = await t.run(async (ctx) => {
    const lender = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", "ada"))
      .unique();
    const borrower = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", "ben"))
      .unique();
    if (!lender || !borrower) throw new Error("missing users");
    return await ctx.db.insert("loans", {
      toolId,
      toolName: "Cordless drill",
      toolCategory: "power_tools",
      borrowerId: borrower._id,
      lenderId: lender._id,
      startDate: addDays(today, -5),
      endDate: addDays(today, -1),
      status: "approved",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });
  const key = `${loanId}:${today}`;
  const first = await t.mutation(internal.automation.recordReminder, {
    nonce: "a".repeat(32),
    loanId,
    day: today,
    status: "sent",
    idempotencyKey: key,
  });
  const second = await t.mutation(internal.automation.recordReminder, {
    nonce: "b".repeat(32),
    loanId,
    day: today,
    status: "sent",
    idempotencyKey: key,
  });
  expect(first).toEqual({ ok: true, duplicate: false });
  expect(second).toEqual({ ok: true, duplicate: true });
  const reminders = await t.run(async (ctx) => ctx.db.query("reminders").collect());
  expect(reminders).toHaveLength(1);
  const replay = await t.mutation(internal.automation.recordReminder, {
    nonce: "a".repeat(32),
    loanId,
    day: today,
    status: "sent",
    idempotencyKey: key,
  });
  expect(replay).toEqual({ ok: false, reason: "replayed" });

  const fresh = await t.mutation(internal.automation.recordReminder, {
    nonce: "c".repeat(32),
    loanId,
    day: addDays(today, -1),
    status: "sent",
    idempotencyKey: `${loanId}:${addDays(today, -1)}`,
  });
  expect(fresh).toEqual({ ok: false, reason: "day_mismatch" });

  const requests = await ben.query(api.loans.myRequests, {});
  expect(requests[0]?.activity.filter((event) => event.kind === "reminder_sent")).toHaveLength(
    1,
  );
});

test("demo seed is idempotent and can attach listings to a real Clerk id", async () => {
  const t = makeTest();
  const first = await t.mutation(internal.seed.loadDemo, {});
  const second = await t.mutation(internal.seed.loadDemo, {});
  expect(second).toEqual(first);
  expect(second.tools).toBe(6);
  const publicTools = await t.query(api.tools.listPublic, {});
  expect(publicTools).toHaveLength(6);
  expect(publicTools.every((tool) => Object.keys(tool).sort().join() === "category,name")).toBe(
    true,
  );

  const cleared = await t.mutation(internal.seed.resetDemo, {});
  expect(cleared.tools).toBe(6);
  expect(await t.query(api.tools.listPublic, {})).toEqual([]);
  await t.mutation(internal.seed.loadDemo, {});
  expect(await t.query(api.tools.listPublic, {})).toHaveLength(6);

  await t.mutation(internal.seed.loadDemo, { attachToClerkId: "user_real" });
  const me = person(t, "user_real");
  await me.mutation(api.users.sync, {});
  const listings = await me.query(api.tools.myListings, {});
  expect(listings.map((tool) => tool.name)).toContain("Pruning saw");
  const incoming = await me.query(api.loans.incoming, {});
  expect(incoming.some((loan) => loan.status === "pending" && loan.toolName === "Pruning saw")).toBe(
    true,
  );
  const overdue = (await me.query(api.loans.myRequests, {})).find((loan) => loan.overdue);
  expect(overdue?.activity[0]?.kind).toBe("reminder_sent");
});
