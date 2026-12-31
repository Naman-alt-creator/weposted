"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { websiteOf } from "@/core/links";
import { api, messageOf } from "./api";
import { useAction } from "./feedback";
import { takeLink } from "./idea";
import type { Strategy } from "./types";

const short = (link: string) => link.replace(/^https?:\/\/(www\.)?|\/+$/g, "");

/** One box for someone's website. It starts the analysis, which goes on by itself on the Home page. */
export function SourceForm({ initial = "", button = "Analyse my website", ask, setup, children }: { initial?: string; button?: string; /** In setup the strategy waits for the other answers, on the next screen. */ setup?: { make: () => Promise<void>; next: string }; /** Something would be replaced, so wait for them to press the button. */ ask?: boolean; children?: React.ReactNode }) {
  const [text, setText] = useState(() => websiteOf(initial).link); // an older strategy may have started from something else
  const [wrong, setWrong] = useState("");
  const { busy, run } = useAction();
  const router = useRouter();
  const make = (from: string) => {
    const site = websiteOf(from);
    if (!site.link) { setWrong(site.why); return; }
    run("make", async () => {
      setWrong("");
      try {
        await setup?.make();
        await api("POST", "/analysis", { link: site.link, ...(setup && { wait: true }) });
        router.push(setup?.next ?? "/home");
        if (!setup) router.refresh();
        await new Promise(() => {}); // the button stays pressed until the next page is there
      } catch (e) { setWrong(messageOf(e)); }
    });
  };
  // Given on the landing page: they already asked for it to be read.
  useEffect(() => { const given = takeLink(); if (given) { setText(given); if (!ask) make(given); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form className="section" noValidate onSubmit={(e) => { e.preventDefault(); make(text); }}>
      <div className="field"><label htmlFor="source" className={setup && "sr"}>Your website</label>
        <input id="source" autoFocus inputMode="url" autoComplete="url" autoCapitalize="off" spellCheck={false} maxLength={2000} readOnly={!!busy} aria-invalid={!!wrong} aria-describedby="source-help" value={text} placeholder="yourcompany.com" onChange={(e) => { setText(e.target.value); setWrong(""); }} />
        <span className={wrong ? "help err" : "help"} id="source-help" role="status">{wrong || setup ? "WePosted reads it while you answer two questions." : "WePosted reads your public pages. It changes nothing on your site."}</span></div>
      <div className="actions">{!busy && children}<button className="btn primary" disabled={!!busy || !text.trim()}>{busy ? "Starting…" : button}</button></div>
    </form>
  );
}

/** What the plan was drafted from. */
export function DraftedFrom({ strategy }: { strategy: Strategy }) {
  return <p className="meta">Drafted from {strategy.pages.length ? strategy.pages.map((p, i) => <span key={p}>{i > 0 && ", "}<a href={p} target="_blank" rel="noreferrer">{short(p)}</a></span>) : "your own words"}.</p>;
}
