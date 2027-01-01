"use client";
import { useState } from "react";
import type { AutoAgent } from "@/db/schema";
import { api } from "./api";
import { useAction } from "./feedback";
import type { Every } from "./types";

const SAY: Record<Every, string> = { day: "Every day", often: "Three times a week", week: "Every week", twice: "Twice a month", off: "Only when I ask" };
const HAS: Record<AutoAgent, Every[]> = { seo: ["day", "week", "off"], aeo: ["twice", "off"], geo: ["twice", "off"], reddit: ["often", "week", "off"], writer: ["day", "often", "week", "off"], refresh: ["week", "off"], code: ["day", "week", "off"] };

/** How often an agent works without being asked. */
export function EveryPick({ agent, every, label }: { agent: AutoAgent; every: Every; label: string }) {
  const [now, setNow] = useState(every);
  const { busy, run } = useAction();
  const pick = (to: Every) => { const had = now; setNow(to); run("every", async () => { try { await api("PUT", `/schedules/${agent}`, { every: to }); } catch (e) { setNow(had); throw e; } }); };
  return <label className="every"><span className="meta">{label}</span><select className="chip" disabled={!!busy} value={now} onChange={(e) => pick(e.target.value as Every)}>{HAS[agent].map((x) => <option key={x} value={x}>{SAY[x]}</option>)}</select></label>;
}
