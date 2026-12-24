// Dates are always shown in the workspace's timezone and built by hand, so server and browser agree exactly.
import { zoned } from "@/core/time";

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const two = (n: number) => String(n).padStart(2, "0");

const at = (iso: string, tz: string) => zoned(new Date(iso), tz);
export const clock = (iso: string, tz: string) => { const z = at(iso, tz); return `${two(z.hour)}:${two(z.minute)}`; };
export const date = (iso: string, tz: string) => { const z = at(iso, tz); return `${WEEKDAYS[z.weekday].slice(0, 3)} ${z.day} ${MONTHS[z.month - 1].slice(0, 3)}`; };
export const when = (iso: string, tz: string) => `${date(iso, tz)}, ${clock(iso, tz)}`;
export const dayKey = (iso: string, tz: string) => { const z = at(iso, tz); return `${z.year}-${two(z.month)}-${two(z.day)}`; };
/** The value of a datetime-local input, which the API reads in the workspace's timezone. */
export const localInput = (iso: string, tz: string) => `${dayKey(iso, tz)}T${clock(iso, tz)}`;
export const dayName = (key: string) => { const [y, m, d] = key.split("-").map(Number); return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1]}`; };

/** "5 Jan" from "2027-01-05". */
export const dayText = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)}`;

const parse = (key: string) => { const [y, m, d] = key.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
export const isDay = (key?: string): key is string => !!key && /^\d{4}-\d{2}-\d{2}$/.test(key) && !Number.isNaN(+parse(key)) && parse(key).toISOString().startsWith(key);
export const addDays = (key: string, n: number) => new Date(+parse(key) + n * 86400_000).toISOString().slice(0, 10);
export const addMonths = (key: string, n: number) => { const d = parse(key); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 10); };
/** The Monday on or before a day. */
export const monday = (key: string) => addDays(key, -((parse(key).getUTCDay() + 6) % 7));

export function compact(n: number | null): string {
  if (n === null) return "–";
  if (n < 10_000) return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const [v, unit] = n < 1e6 ? [n / 1e3, "K"] : [n / 1e6, "M"];
  return `${v >= 100 ? Math.round(v) : Math.round(v * 10) / 10}${unit}`;
}
export const percent = (n: number | null) => (n === null ? "–" : `${n}%`);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const nameOf = (p: { title: string; body?: string }) => p.title.trim() || (p.body ?? "").trim().split("\n")[0].slice(0, 90) || "Untitled";

export const STATUS: Record<string, string> = { draft: "draft", scheduled: "scheduled", publishing: "publishing", published: "published", needs_action: "needs you", failed: "failed" };
export const needsPerson = (s: string) => s === "failed" || s === "needs_action";
