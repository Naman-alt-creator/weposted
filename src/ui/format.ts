// Dates are always shown in the workspace's timezone and built by hand, so server and browser agree exactly.
import { dayKey, zoned } from "@/core/time";

export { addDays, dayKey, isDay, monday } from "@/core/time";

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const two = (n: number) => String(n).padStart(2, "0");

const at = (iso: string, tz: string) => zoned(new Date(iso), tz);
export const clock = (iso: string, tz: string) => { const z = at(iso, tz); return `${two(z.hour)}:${two(z.minute)}`; };
export const date = (iso: string, tz: string) => { const z = at(iso, tz); return `${WEEKDAYS[z.weekday].slice(0, 3)} ${z.day} ${MONTHS[z.month - 1].slice(0, 3)}`; };
export const when = (iso: string, tz: string) => `${date(iso, tz)}, ${clock(iso, tz)}`;
/** The value of a datetime-local input, which the API reads in the workspace's timezone. */
export const localInput = (iso: string, tz: string) => `${dayKey(iso, tz)}T${clock(iso, tz)}`;
export const dayName = (key: string) => { const [y, m, d] = key.split("-").map(Number); return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1]}`; };

/** "5 Jan" from "2027-01-05". */
export const dayText = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)}`;

export const addMonths = (key: string, n: number) => { const [y, m] = key.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10); };

export function compact(n: number | null): string {
  if (n === null) return "–";
  if (n < 10_000) return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const [v, unit] = n < 1e6 ? [n / 1e3, "K"] : [n / 1e6, "M"];
  return `${v >= 100 ? Math.round(v) : Math.round(v * 10) / 10}${unit}`;
}
export const percent = (n: number | null) => (n === null ? "–" : `${n}%`);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** A post's title, or its first line, cut after a whole word. */
export const nameOf = (p: { title: string; body?: string }) => {
  const line = p.title.trim() || (p.body ?? "").trim().split("\n")[0] || "Untitled";
  return line.length > 90 ? `${line.slice(0, 89).replace(/\s+\S*$/, "").replace(/[\s,;:.]+$/, "")}…` : line;
};

export const STATUS: Record<string, string> = { draft: "draft", scheduled: "coming up", publishing: "publishing", published: "published", needs_action: "needs you", failed: "failed" };
export const needsPerson = (s: string) => s === "failed" || s === "needs_action";
