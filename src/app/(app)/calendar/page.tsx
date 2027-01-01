import type { Metadata } from "next";
import { load } from "@/server/page";
import { Calendar, type View } from "@/ui/calendar";
import { addDays, addMonths, dayKey, isDay, monday } from "@/ui/format";
import { CalendarList } from "./list";
import type { Platforms, Version, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Calendar" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; date?: string; platform?: string; list?: string }> }) {
  const q = await searchParams;
  if (q.view === "list") return <CalendarList q={q} />;
  const [{ timezone }, { platforms }] = await Promise.all([load<Workspace>("workspace.get"), load<Platforms>("platforms.list")]);
  const view: View = q.view === "month" ? "month" : "week";
  const today = dayKey(new Date().toISOString(), timezone);
  const date = isDay(q.date) ? q.date : today;
  const platform = platforms.find((p) => p.id === q.platform)?.id;
  const first = view === "month" ? monday(`${date.slice(0, 8)}01`) : monday(date);
  // Whole weeks up to the end of the month: four, five or six rows.
  const end = view === "month" ? addDays(monday(addDays(addMonths(date, 1), -1)), 7) : addDays(first, 7);
  const days: string[] = [];
  for (let d = first; d < end; d = addDays(d, 1)) days.push(d);
  const { items } = await load<{ items: Version[] }>("calendar.list", { from: `${first}T00:00`, to: `${end}T00:00`, platform });
  return <Calendar view={view} date={date} today={today} days={days} items={items.filter((v) => dayKey((v.publishedAt ?? v.scheduledAt)!, timezone) < end)} timezone={timezone} platform={platform} platforms={platforms.map(({ id, name, connected }) => ({ id, name, connected }))} />;
}
