import type { Metadata } from "next";
import { load } from "@/server/page";
import { AiOff } from "@/ui/ai-off";
import { isDay } from "@/ui/format";
import type { Week } from "@/ui/types";
import { WeekPage } from "@/ui/week";

export const metadata: Metadata = { title: "Week" };

export default async function Page({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const { week: asked } = await searchParams;
  const week = await load<Week>("week.get", isDay(asked) ? { week: asked } : {});
  return <><AiOff /><WeekPage key={week.week} week={week} /></>;
}
