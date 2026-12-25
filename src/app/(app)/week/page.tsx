import type { Metadata } from "next";
import { load } from "@/server/page";
import { AiOff } from "@/ui/ai-off";
import { isDay, monday } from "@/ui/format";
import { SummaryPage } from "@/ui/summary";
import type { Summary, Week } from "@/ui/types";
import { WeekPage } from "@/ui/week";

export const metadata: Metadata = { title: "Week" };

export default async function Page({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const { week: asked } = await searchParams;
  if (asked === "last") return <SummaryPage s={await load<Summary>("week.summary")} />;
  const week = await load<Week>("week.get", isDay(asked) ? { week: asked } : {});
  if (week.week < week.current) return <SummaryPage s={await load<Summary>("week.summary", { week: monday(week.week) })} />;
  return <><AiOff /><WeekPage key={week.week} week={week} /></>;
}
