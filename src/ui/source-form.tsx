"use client";
import { useEffect, useState } from "react";
import { MAX_LINKS, splitSource, walled } from "@/core/links";
import { api, messageOf } from "./api";
import { useAction } from "./feedback";
import { takeLink } from "./idea";
import type { Strategy } from "./types";

const short = (link: string) => link.replace(/^https?:\/\/(www\.)?|\/+$/g, "");
const and = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);

/** Nothing but links to networks that keep profiles to themselves. */
const onlyClosed = (text: string) => { const { links, words } = splitSource(text); return !words && links.length > 0 && links.every((l) => walled(l)); };

/** One box for anything that says who someone is. It drafts their strategy from it. */
export function SourceForm({ initial = "", button = "Draft my strategy", ask, before, onDone, children }: { initial?: string; button?: string; /** Something would be replaced, so wait for them to press the button. */ ask?: boolean; before?: () => Promise<void>; onDone: (s: Strategy) => void; children?: React.ReactNode }) {
  const [text, setText] = useState(initial);
  const [wrong, setWrong] = useState("");
  const { busy, run } = useAction();
  const make = (from: string) => run("make", async () => {
    setWrong("");
    try {
      await before?.();
      onDone((await api<{ strategy: Strategy }>("POST", "/strategy", { link: from })).strategy);
    } catch (e) { setWrong(messageOf(e)); }
  });
  // Pasted on the landing page: they already asked for it to be read.
  useEffect(() => { const pasted = takeLink(); if (pasted) { setText(pasted); if (!ask && !onlyClosed(pasted)) make(pasted); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const { links } = splitSource(text);
  const closed = [...new Set(links.map(walled).filter((n) => n !== undefined))];
  // Known before asking the server, so say it while they are still typing.
  const stuck = onlyClosed(text);
  const readable = links.filter((l) => !walled(l)).slice(0, MAX_LINKS);
  return (
    <form className="section" onSubmit={(e) => { e.preventDefault(); make(text); }}>
      <div className="field"><label htmlFor="source">Your links, or a few words</label>
        <textarea id="source" autoFocus rows={3} maxLength={4000} autoCapitalize="off" spellCheck={false} readOnly={!!busy} aria-describedby="source-help" value={text} placeholder={"yoursite.com\ngithub.com/you"}
          onChange={(e) => { setText(e.target.value); setWrong(""); }} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <span className="help" id="source-help" role="status">{stuck ? <><b>{and(closed)} {closed.length > 1 ? "don't" : "doesn't"} let other apps read profiles.</b> Add one more link, or a line about what you do and who it&apos;s for.</>
          : closed.length > 0 ? `WePosted can't read ${and(closed)}, so it works from the rest.`
          : `Up to ${MAX_LINKS} links, and only what's public there is read. No link? A line or two about what you do works too.`}</span></div>
      {wrong && <div className="banner failed" role="alert"><span>{wrong}</span></div>}
      {busy && <p className="note" role="status"><b>{readable.length ? `Reading ${and(readable.map((l) => (short(l).length > 40 ? `${short(l).slice(0, 40)}…` : short(l))))}` : "Reading what you wrote"}</b>Then it works out who you&apos;re for and what to post about. This can take a minute.</p>}
      <div className="actions"><button className="btn primary" disabled={!!busy || stuck || text.trim().length < 3}>{busy ? "Working…" : button}</button>{!busy && children}</div>
    </form>
  );
}

/** What the plan was drafted from, and what couldn't be read. */
export function DraftedFrom({ strategy }: { strategy: Strategy }) {
  const own = splitSource(strategy.source).words;
  return (
    <p className="meta">Drafted from {own && "your own words"}{own && strategy.pages.length > 0 && " and "}{strategy.pages.map((p, i) => <span key={p}>{i > 0 && ", "}<a href={p} target="_blank" rel="noreferrer">{short(p)}</a></span>)}.
      {strategy.skipped.map((s) => <span key={s.link}><br />Not read: {short(s.link)}. {s.why}</span>)}</p>
  );
}
