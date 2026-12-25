export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock parts of an instant in a timezone. */
export function zoned(d: Date, tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(d).map((x) => [x.type, Number(x.value)]),
  ) as Record<"year" | "month" | "day" | "hour" | "minute" | "second", number>;
  return { ...p, weekday: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() };
}

/** The instant when a timezone's clock shows this time. Handles daylight saving changes. */
export function fromZoned(year: number, month: number, day: number, hour: number, minute: number, tz: string): Date {
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const z = zoned(new Date(guess), tz);
    guess += wanted - Date.UTC(z.year, z.month - 1, z.day, z.hour, z.minute);
  }
  return new Date(guess);
}

export type Slot = { weekday: number; time: string };

/** Upcoming queue times in order, starting after `from`. */
export function* upcomingSlots(slots: Slot[], tz: string, from: Date, days = 180): Generator<Date> {
  const start = zoned(from, tz);
  const sorted = [...slots].sort((a, b) => a.time.localeCompare(b.time));
  for (let i = 0; i <= days; i++) {
    const d = new Date(Date.UTC(start.year, start.month - 1, start.day + i));
    for (const s of sorted) {
      if (s.weekday !== d.getUTCDay()) continue;
      const [h, m] = s.time.split(":").map(Number);
      const at = fromZoned(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), h, m, tz);
      if (at > from) yield at;
    }
  }
}

// Days as "2027-01-05".
const two = (n: number) => String(n).padStart(2, "0");
const parse = (key: string) => { const [y, m, d] = key.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
export const dayKey = (at: string | Date, tz: string) => { const z = zoned(new Date(at), tz); return `${z.year}-${two(z.month)}-${two(z.day)}`; };
export const isDay = (key?: string): key is string => !!key && /^\d{4}-\d{2}-\d{2}$/.test(key) && !Number.isNaN(+parse(key)) && parse(key).toISOString().startsWith(key);
export const addDays = (key: string, n: number) => new Date(+parse(key) + n * 86400_000).toISOString().slice(0, 10);
/** The Monday on or before a day. */
export const monday = (key: string) => addDays(key, -((parse(key).getUTCDay() + 6) % 7));
/** The moment a day starts in a timezone. */
export const dayStart = (key: string, tz: string) => { const [y, m, d] = key.split("-").map(Number); return fromZoned(y, m, d, 0, 0, tz); };
