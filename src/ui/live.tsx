"use client";
// The terminal at the top of Home: what WePosted is doing with someone's website, as it happens.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useAction } from "./feedback";
import { date } from "./format";
import type { Analysis } from "./types";

type Step = Analysis["steps"][number];
const SIGN: Record<Step["state"], string> = { asking: "·", waiting: "·", working: "›", done: "✓", skipped: "–", held: "◦", failed: "!" };
const SAID: Record<Step["state"], string> = { asking: "waiting", waiting: "waiting", working: "working", done: "done", skipped: "skipped", held: "waiting for a plan", failed: "didn't work" };
const host = (link: string) => link.replace(/^https?:\/\/(www\.)?|\/+$/g, "");
const over = (a: Analysis) => a.steps.filter((s) => !["asking", "waiting", "working"].includes(s.state)).length;

/** Asks how far it is while it runs, and brings the rest of the page up to date whenever a step ends. */
export function Live({ initial, timezone, planned }: { initial: Analysis; timezone: string; /** Someone pays for this brand, or nobody has to. */ planned: boolean }) {
  const [a, setA] = useState(initial);
  const router = useRouter();
  const { busy, run } = useAction();
  const ended = useRef(over(initial));
  useEffect(() => { setA(initial); ended.current = over(initial); }, [initial]);
  useEffect(() => {
    if (!a.running) return;
    let stop = false;
    const t = setTimeout(async function ask() {
      const next = (await api<{ analysis: Analysis | null }>("GET", "/analysis").catch(() => null))?.analysis;
      if (stop) return;
      if (next) {
        if (over(next) !== ended.current || !next.running) { ended.current = over(next); router.refresh(); }
        setA(next); // asks again, because the answer is a new object
      } else setTimeout(() => { if (!stop) ask(); }, 5000);
    }, 2500);
    return () => { stop = true; clearTimeout(t); };
  }, [a, router]);
  const again = () => run("again", async () => { setA(await api<Analysis>("POST", "/analysis", {})); router.refresh(); });
  // They left setup before the last question, so the strategy starts now.
  const asking = initial.steps.some((s) => s.state === "asking");
  useEffect(() => { if (asking) api<Analysis>("POST", "/analysis", {}).then(setA, () => {}); }, [asking]);
  const n = over(a);
  const body = (
    <div className="run-lines">
      <p><span className="ok" aria-hidden>~ </span><span className="muted" aria-hidden>$ </span>weposted analyse {host(a.link)}</p>
      <ul>{a.steps.map((s) => (
        <li key={s.id} data-state={s.state}><span aria-hidden>{SIGN[s.state]}</span><b>{s.name}<span className="sr">, {SAID[s.state]}</span></b><span>{s.said.length ? s.said.map((line, i) => <span key={i}>{line}</span>) : <span aria-hidden>{s.state === "working" ? "Starting" : SAID[s.state]}</span>}</span></li>
      ))}</ul>
      <p><span className="ok" aria-hidden>~ </span><span className="muted" aria-hidden>$ </span>{!a.running && <span className="muted">Finished {date(a.finishedAt!, timezone)}. </span>}<i className="caret" aria-hidden /></p>
    </div>
  );
  const bar = <><span className="run-tab"><i aria-hidden>&gt;_</i>{host(a.link)}</span><span className="grow">{a.running ? `${n} of ${a.steps.length} steps done` : a.failed ? "Some steps didn't work" : a.held && !planned ? "The agents start when you choose a plan" : "Everything it did"}</span></>;
  return (
    <section className="section" aria-label="Website analysis">
      <p className="sr" role="status">{a.running ? `Working on ${host(a.link)}. ${n} of ${a.steps.length} steps done.` : "The analysis is finished."}</p>
      {a.running ? <div className="run"><div className="run-bar">{bar}</div>{body}</div>
        : <details className="run"><summary className="run-bar">{bar}<span className="link">Show</span></summary>{body}</details>}
      {!a.running && (a.failed || (a.held && planned)) && <div className="actions"><button type="button" className="btn small" disabled={!!busy} onClick={again}>{busy ? "Starting…" : a.failed ? "Try those steps again" : "Start the agents"}</button></div>}
      {!a.running && a.held && !planned && <div className="banner"><span><b>Your strategy and site check are done</b><br /><span className="muted">Choose a plan and the agents write your first posts, article, replies and fixes from them.</span></span><Link className="btn primary" href="/settings/plan">Choose a plan</Link></div>}
    </section>
  );
}
