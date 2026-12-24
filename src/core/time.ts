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
