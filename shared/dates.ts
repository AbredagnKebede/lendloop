import { LIMITS } from "./text";

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type RangeIssue =
  | "invalid_start"
  | "invalid_end"
  | "end_before_start"
  | "start_in_past"
  | "range_too_long";

export const RANGE_MESSAGES: Record<RangeIssue, string> = {
  invalid_start: "Enter a real start date.",
  invalid_end: "Enter a real end date.",
  end_before_start: "The end date has to be on or after the start date.",
  start_in_past: "The start date can't be in the past.",
  range_too_long: `Loans can run up to ${LIMITS.maxLoanDays} days.`,
};

export type Availability = "available" | "reserved" | "on_loan" | "overdue";

export function isValidCivilDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function daysBetween(start: string, end: string): number {
  const [ys, ms, ds] = start.split("-").map(Number);
  const [ye, me, de] = end.split("-").map(Number);
  const a = Date.UTC(ys, ms - 1, ds);
  const b = Date.UTC(ye, me - 1, de);
  return Math.round((b - a) / 86_400_000);
}

export function rangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export function validateLoanRange(
  start: string,
  end: string,
  today: string,
): RangeIssue | null {
  if (!isValidCivilDate(start)) return "invalid_start";
  if (!isValidCivilDate(end)) return "invalid_end";
  if (end < start) return "end_before_start";
  if (start < today) return "start_in_past";
  if (daysBetween(start, end) > LIMITS.maxLoanDays) return "range_too_long";
  return null;
}

export function isOverdue(endDate: string, today: string): boolean {
  return endDate < today;
}

export function daysOverdue(endDate: string, today: string): number {
  if (endDate >= today) return 0;
  return daysBetween(endDate, today);
}

export function reminderIdempotencyKey(loanId: string, day: string): string {
  return `${loanId}:${day}`;
}

export function todayInTimeZone(timeZone: string, now = new Date()): string {
  if (timeZone === "UTC") return now.toISOString().slice(0, 10);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) {
    throw new Error("Could not format the calendar day.");
  }
  return `${year}-${month}-${day}`;
}

export function availabilityFor(
  loans: { startDate: string; endDate: string }[],
  today: string,
): Availability {
  if (loans.some((loan) => loan.startDate <= today && today <= loan.endDate)) {
    return "on_loan";
  }
  if (loans.some((loan) => loan.endDate < today)) return "overdue";
  if (loans.some((loan) => loan.startDate > today)) return "reserved";
  return "available";
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatAgo(timestamp: number, now = Date.now()): string {
  const delta = Math.max(0, now - timestamp);
  if (delta < MINUTE) return "just now";
  if (delta < HOUR) {
    const minutes = Math.floor(delta / MINUTE);
    return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  }
  if (delta < DAY) {
    const hours = Math.floor(delta / HOUR);
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }
  const days = Math.floor(delta / DAY);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
