"use client";
import Link from "next/link";
import { useState } from "react";
import { openChat } from "./chat";
import { compact, dayText, plural, when } from "./format";
import { Head } from "./head";
import { Glyph } from "./icons";
import { Instructions } from "./instructions";
import type { Agent } from "./types";

const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** One channel's agent: what it goes by, what you told it, and what it has lined up. */
export function AgentPage({ agent: a, timezone, children }: { agent: Agent; timezone: string; children?: React.ReactNode }) {
  const [telling, setTelling] = useState(false);
  const on = a.own.filter((r) => !r.over);
  return (
    <>
      <Head title={<span className="actions"><Glyph id={a.platform} name={a.platformName} />{a.name}</span>} meta={a.accounts.map((x) => x.handle).join(", ") || "Not connected"}>
        {a.accounts.some((x) => x.status === "expired") && <Link className="btn" href="/channels">Reconnect</Link>}
        {a.accounts.length ? <button type="button" className={children ? "btn" : "btn primary"} onClick={() => openChat(a.platform)}>Chat</button> : <Link className="btn primary" href="/channels">Connect {a.platformName}</Link>}
      </Head>
      {children && <div className="page mid">{children}</div>}
      <div className="page mid agent-page">
        <div className="stack">
          <section className="section">
            <div className="between"><h2>Your instructions</h2><button type="button" className="btn small" onClick={() => setTelling(true)}>{on.length ? "Change" : "Add"}</button></div>
            {on.length ? <ul className="rows">{on.map((r) => <li key={r.text} className="row"><p className="grow">{r.text}</p>{r.until && <span className="meta">Until {dayText(r.until)}</span>}</li>)}</ul> : <p className="muted">Nothing for {a.platformName} yet.{a.shared.length > 0 && " It follows the ones you gave for every channel."}</p>}
            <p className="meta">It follows these in everything it writes for {a.platformName}. They win over what it knows below, except for the length limit.</p>
          </section>
          <section className="section">
            <h2>What it knows about {a.platformName}</h2>
            <ul className="rows">{a.advice.map((x) => <li key={x.text} className="row"><p>{x.text}{x.from && <> <a className="link quiet meta" href={x.from} target="_blank" rel="noreferrer">{host(x.from)}</a></>}</p></li>)}</ul>
            <p className="meta">Up to {a.maxText.toLocaleString("en-US")} characters. {a.formats.join(", ")}.{a.publishing === "assisted" && ` ${a.platformName} doesn't let apps publish, so you copy the finished post there yourself.`} {a.advice.some((x) => x.from) ? "A link shows where a platform says so itself." : `${a.platformName} doesn't explain how it chooses what people see, so this is about writing well there.`}</p>
          </section>
        </div>
        <div className="stack">
          <section className="section">
            <h2>Next posts</h2>
            {a.upcoming.length ? <ul className="rows">{a.upcoming.map((v) => <li key={v.id}><Link className="row" href={`/compose/${v.postId}?version=${v.id}`}><span className="grow two">{v.content.title || v.content.text || v.content.parts[0]}</span><span className="meta">{when(v.scheduledAt!, timezone)}</span></Link></li>)}</ul>
              : <p className="muted">Nothing is coming up on {a.platformName}. <Link className="link" href="/compose">Write a post</Link></p>}
          </section>
          {a.best.length > 0 && <section className="section">
            <h2>Best in the last 90 days</h2>
            <ul className="rows">{a.best.map((x) => <li key={x.versionId} className="row"><span className="grow two">{x.url ? <a href={x.url} target="_blank" rel="noreferrer">{x.text}</a> : x.text}</span><span className="meta num">{plural(x.engagements ?? 0, "reaction")}{x.impressions !== null && <><br />{compact(x.impressions)} impressions</>}</span></li>)}</ul>
          </section>}
        </div>
      </div>
      {telling && <Instructions platform={a.platform} platformName={a.platformName} onClose={() => setTelling(false)} />}
    </>
  );
}
