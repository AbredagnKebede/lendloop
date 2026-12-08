import { describe, expect, test } from "vitest";
import {
  addDays,
  availabilityFor,
  daysBetween,
  formatAgo,
  isOverdue,
  isValidCivilDate,
  rangesOverlap,
  reminderIdempotencyKey,
  todayInTimeZone,
  validateLoanRange,
} from "./dates";

describe("loan dates", () => {
  test("rejects calendar dates that are not real", () => {
    expect(isValidCivilDate("2026-02-31")).toBe(false);
    expect(isValidCivilDate("2026-13-01")).toBe(false);
    expect(isValidCivilDate("2026-1-1")).toBe(false);
    expect(isValidCivilDate("2026-12-08")).toBe(true);
  });

  test("treats ranges as inclusive on both ends", () => {
    expect(rangesOverlap("2026-12-01", "2026-12-05", "2026-12-05", "2026-12-07")).toBe(
      true,
    );
    expect(rangesOverlap("2026-12-01", "2026-12-05", "2026-12-06", "2026-12-07")).toBe(
      false,
    );
    expect(rangesOverlap("2026-12-10", "2026-12-12", "2026-12-01", "2026-12-02")).toBe(
      false,
    );
  });

  test("validates a borrow range against today", () => {
    const today = "2026-12-08";
    expect(validateLoanRange("2026-12-09", "2026-12-08", today)).toBe("end_before_start");
    expect(validateLoanRange("2026-12-07", "2026-12-09", today)).toBe("start_in_past");
    expect(validateLoanRange("2026-02-31", "2026-03-02", today)).toBe("invalid_start");
    expect(validateLoanRange(today, addDays(today, 91), today)).toBe("range_too_long");
    expect(validateLoanRange(today, addDays(today, 90), today)).toBeNull();
    expect(daysBetween(today, addDays(today, 90))).toBe(90);
  });

  test("a loan is overdue only after its end date", () => {
    expect(isOverdue("2026-12-07", "2026-12-08")).toBe(true);
    expect(isOverdue("2026-12-08", "2026-12-08")).toBe(false);
  });

  test("derives a stable reminder key from the loan and the day", () => {
    expect(reminderIdempotencyKey("loan_1", "2026-12-08")).toBe("loan_1:2026-12-08");
  });

  test("formats UTC directly and other zones with the calendar parts", () => {
    const instant = new Date("2026-12-08T07:30:00Z");
    expect(todayInTimeZone("UTC", instant)).toBe("2026-12-08");
    expect(todayInTimeZone("America/Los_Angeles", instant)).toBe("2026-12-07");
  });

  test("reports availability from approved loans only", () => {
    const today = "2026-12-08";
    expect(availabilityFor([], today)).toBe("available");
    expect(
      availabilityFor([{ startDate: "2026-12-08", endDate: "2026-12-10" }], today),
    ).toBe("on_loan");
    expect(
      availabilityFor([{ startDate: "2026-12-01", endDate: "2026-12-07" }], today),
    ).toBe("overdue");
    expect(
      availabilityFor([{ startDate: "2026-12-20", endDate: "2026-12-22" }], today),
    ).toBe("reserved");
  });

  test("describes a reminder sent two days ago", () => {
    const now = Date.UTC(2026, 11, 8, 12, 0, 0);
    const then = now - 2 * 24 * 60 * 60 * 1000;
    expect(formatAgo(then, now)).toBe("2 days ago");
    expect(formatAgo(now - 30_000, now)).toBe("just now");
  });
});
