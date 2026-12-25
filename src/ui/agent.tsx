"use client";
import Link from "next/link";
import { useState } from "react";
import { api, messageOf } from "./api";
import { openChat } from "./chat";
import { SAVE_TEXT, useAutosave } from "./editor/autosave";
import { useToast } from "./feedback";
import { compact, plural, when } from "./format";
import { Head } from "./head";
import { Glyph } from "./icons";
import type { Agent } from "./types";

const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** One channel's agent: what it goes by, what you told it, and what it has lined up. */
export function AgentPage({ agent: a, timezone }: { agent: Agent; timezone: string }) {
  const [rules, setRules] = useState(a.rules);
  const save = useAutosave<{ rules: string }>(async (patch) => { await api("PATCH", `/agents/${a.platform}`, patch); });
  const toast = useToast();
  return (
    <>
      <Head title={<span className="actions"><Glyph id={a.platform} name={a.platformName} />{a.name}</span>} meta={a.accounts.map((x) => x.handle).join(", ") || "Not connected"}>
        {a.accounts.some((x) => x.status === "expired") && <Link className="btn" href="/channels">Reconnect</Link>}
        {a.accounts.length ? <button type="button" className="btn primary" onClick={() => openChat(a.platform)}>Chat</button> : <Link className="btn primary" href="/channels">Connect {a.platformName}</Link>}
      </Head>
      <div className="page mid agent-page">
        <div className="stack">
          <section className="section">
            <div className="between"><label htmlFor="rules"><h2>Your rules</h2></label>{save.state === "failed" ? <button type="button" className="link err" onClick={() => save.flush().catch((e) => toast(messageOf(e), true))}>Not saved. Try again</button> : save.state !== "saved" && <span className="meta" role="status">{SAVE_TEXT[save.state]}</span>}</div>
            <textarea id="rules" maxLength={1000} style={{ minHeight: 120 }} value={rules} placeholder={"One per line, such as:\nNo hashtags\nAlways mention that it's open source"} onChange={(e) => { setRules(e.target.value); save.change({ rules: e.target.value }); }} />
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
              : <p className="muted">Nothing is scheduled for {a.platformName}. <Link className="link" href="/compose">Write a post</Link></p>}
          </section>
          {a.best.length > 0 && <section className="section">
            <h2>Best in the last 90 days</h2>
            <ul className="rows">{a.best.map((x) => <li key={x.versionId} className="row"><span className="grow two">{x.url ? <a href={x.url} target="_blank" rel="noreferrer">{x.text}</a> : x.text}</span><span className="meta num">{plural(x.engagements ?? 0, "reaction")}{x.impressions !== null && <><br />{compact(x.impressions)} views</>}</span></li>)}</ul>
          </section>}
        </div>
      </div>
    </>
  );
}
