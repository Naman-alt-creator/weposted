"use client";
import { useEffect, useState } from "react";
import { websiteOf } from "@/core/links";
import { api, messageOf } from "./api";
import { useAction } from "./feedback";
import { takeLink } from "./idea";
import type { Strategy } from "./types";

const short = (link: string) => link.replace(/^https?:\/\/(www\.)?|\/+$/g, "");

/** One box for someone's website. It drafts their strategy from it. */
export function SourceForm({ initial = "", button = "Draft my strategy", ask, before, onDone, children }: { initial?: string; button?: string; /** Something would be replaced, so wait for them to press the button. */ ask?: boolean; before?: () => Promise<void>; onDone: (s: Strategy) => void; children?: React.ReactNode }) {
  const [text, setText] = useState(() => websiteOf(initial).link); // an older strategy may have started from something else
  const [wrong, setWrong] = useState("");
  const { busy, run } = useAction();
  const make = (from: string) => {
    const site = websiteOf(from);
    if (!site.link) { setWrong(site.why); return; }
    run("make", async () => {
      setWrong("");
      try {
        await before?.();
        onDone((await api<{ strategy: Strategy }>("POST", "/strategy", { link: site.link })).strategy);
      } catch (e) { setWrong(messageOf(e)); }
    });
  };
  // Given on the landing page: they already asked for it to be read.
  useEffect(() => { const given = takeLink(); if (given) { setText(given); if (!ask) make(given); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form className="section" noValidate onSubmit={(e) => { e.preventDefault(); make(text); }}>
      <div className="field"><label htmlFor="source">Your website</label>
        <input id="source" autoFocus inputMode="url" autoComplete="url" autoCapitalize="off" spellCheck={false} maxLength={2000} readOnly={!!busy} aria-invalid={!!wrong} aria-describedby="source-help" value={text} placeholder="yourcompany.com" onChange={(e) => { setText(e.target.value); setWrong(""); }} />
        <span className={wrong ? "help err" : "help"} id="source-help" role="status">{wrong || "WePosted reads up to five public pages of it."}</span></div>
      {busy && <p className="note" role="status"><b>Reading {short(text).slice(0, 60)}</b>Then it works out who you&apos;re for and what to post about. This can take a minute.</p>}
      <div className="actions">{!busy && children}<button className="btn primary" disabled={!!busy || !text.trim()}>{busy ? "Working…" : button}</button></div>
    </form>
  );
}

/** What the plan was drafted from. */
export function DraftedFrom({ strategy }: { strategy: Strategy }) {
  return <p className="meta">Drafted from {strategy.pages.length ? strategy.pages.map((p, i) => <span key={p}>{i > 0 && ", "}<a href={p} target="_blank" rel="noreferrer">{short(p)}</a></span>) : "your own words"}.</p>;
}
