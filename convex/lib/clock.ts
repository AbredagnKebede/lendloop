import { todayInTimeZone } from "../../shared/dates";

export function appTimeZone(): string {
  return process.env.LENDLOOP_TIMEZONE || "UTC";
}

export function currentDay(now = new Date()): string {
  return todayInTimeZone(appTimeZone(), now);
}
