"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CONTENT_TYPES, GOALS } from "@/core/aims";
import { api } from "./api";
import { useAction } from "./feedback";
import { Picks } from "./picks";
import { DraftedFrom, SourceForm } from "./source-form";
import type { Strategy, Week } from "./types";
import { Words } from "./words";

const go = (step: string) => `/onboarding?step=${step}`;

const ASKS = {
  goals: { field: "goals", options: GOALS, label: "What do you want from your marketing?", own: "sell out my next workshop", next: "content" },
  content: { field: "contentTypes", options: CONTENT_TYPES, label: "What do you want to post?", own: "book reviews", next: "link" },
} as const;

/** One question with answers to tap. The workspace is made with sensible settings on the first one, so nobody starts with a form. */
export function AskStep({ about, name, initial }: { about: keyof typeof ASKS; /** Set while the workspace is still to be made. */ name: string | null; initial: string[] }) {
  const a = ASKS[about];
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const missing = useRef(name !== null);
  const { busy, run } = useAction();
  const make = async () => {
    if (!missing.current) return;
    await api("POST", "/workspace", { name, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" })
      .catch(() => api("POST", "/workspace", { name, timezone: "UTC" })); // the browser's name for its timezone may be unknown to the server
    missing.current = false;
    window.history.replaceState(null, "", go(about)); // a reload comes back to this question
  };
  const leave = (save: boolean) => run(save ? "save" : "skip", async () => {
    await make();
    if (save) await api("PATCH", "/brand", { [a.field]: value.map((v) => v.trim()).filter(Boolean) });
    router.push(go(a.next));
  });
  return (
    <form className="section" style={{ gap: 32 }} onSubmit={(e) => { e.preventDefault(); leave(true); }}>
      <Picks id={about} label={a.label} options={a.options} own={a.own} value={value} onChange={setValue} />
      <div className="actions"><button type="button" className="btn ghost" disabled={!!busy} onClick={() => leave(false)}>Skip</button><button className="btn primary" disabled={!!busy || !value.some((v) => v.trim())}>{busy === "save" ? "Saving…" : "Continue"}</button></div>
    </form>
  );
}

/** Anything that says who they are. Their strategy is drafted from it. */
export function LinkStep({ initial }: { initial?: string }) {
  const router = useRouter();
  return <SourceForm initial={initial} button="Draft my strategy" onDone={() => router.push(go("check"))}><Link className="btn ghost" href="/home">Skip for now</Link></SourceForm>;
}

/** What WePosted understood, short enough to read in one go. The rest is on the Strategy page. */
export function CheckStep({ strategy, next }: { strategy: Strategy; next: string }) {
  const [v, setV] = useState({ about: strategy.about, audience: strategy.audience, message: strategy.message, tone: strategy.tone });
  const [topics, setTopics] = useState(strategy.topics.map((t) => t.name));
  const { busy, run } = useAction();
  const router = useRouter();
  const area = (key: keyof typeof v, label: string, placeholder: string, max: number) => <div className="field"><label htmlFor={key}>{label}</label><textarea id={key} rows={2} maxLength={max} placeholder={placeholder} value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} /></div>;
  const save = () => run("save", async () => {
    await api("PATCH", "/strategy", { ...v, topics: topics.slice(0, 8).map((name) => strategy.topics.find((t) => t.name === name) ?? { name, why: "" }) });
    await api("POST", "/strategy/approve");
    window.scrollTo(0, 0); // the button is at the bottom of a long page
    router.push(next);
  });
  return (
    <form className="section" style={{ gap: 24 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <DraftedFrom strategy={strategy} />
      {area("about", "What you do", "I run a two-person bakery and write about small business", 2000)}
      {area("audience", "Who it's for", "Other shop owners in their first few years", 1000)}
      {area("message", "What to be known for", "The one thing people should remember about you", 300)}
      {area("tone", "How you sound", "Plain and warm. Short sentences. No hype.", 1000)}
      <Words id="topics" label="What to post about" placeholder="Add a topic and press Enter" value={topics} onChange={setTopics} />
      {strategy.ideas.length > 0 && <div className="section" style={{ gap: 8 }}><h2>First posts it would write</h2><ul className="rows">{strategy.ideas.slice(0, 5).map((i) => <li className="row" key={i.title}>{i.title}</li>)}</ul><p className="meta">Change or remove these any time on the Strategy page.</p></div>}
      <div className="foot"><Link className="btn ghost" href={go("link")}>Use another website</Link><button className="btn primary" disabled={!!busy}>{busy ? "Saving…" : "Looks right, continue"}</button></div>
    </form>
  );
}

/** With a plan and somewhere to post, the agents write the first week. It waits for a yes before anything goes out. */
export function StartWeek({ channels }: { channels: number }) {
  const { busy, run } = useAction();
  const router = useRouter();
  return <button type="button" className="btn primary" disabled={!!busy} onClick={() => run("start", async () => {
    // If it can't start, the Week page says what is missing and has the button to try again.
    const planned = await api<Week>("POST", "/week/plan", {}).catch(() => null);
    router.push(planned ? `/week?week=${planned.week}` : "/week");
  })}>{busy ? "Starting…" : `Write my first week for ${channels === 1 ? "it" : `${channels} channels`}`}</button>;
}
