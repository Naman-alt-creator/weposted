import Link from "next/link";
import { addDays } from "./format";

export function WeekTabs({ week, current }: { week: string; current: string }) {
  return <nav className="seg" aria-label="Which week">{([[-7, "Last week"], [0, "This week"], [7, "Next week"]] as const).map(([n, text]) => { const day = addDays(current, n); return <Link key={n} href={`/week?week=${day}`} aria-current={week === day ? "page" : undefined}>{text}</Link>; })}</nav>;
}
