"use client";
import Link from "next/link";
import { useState } from "react";
import { api, messageOf } from "./api";
import { SAVE_TEXT, useAutosave } from "./editor/autosave";
import { Markdown } from "./editor/preview";
import { useToast } from "./feedback";
import { plural } from "./format";
import { Head } from "./head";
import { Icon } from "./icons";
import type { Brand, ContextFile, FileRow, Strategy, Workspace } from "./types";

const slug = (name: string) => name.replace(/\.md$/, "");

/** Everything the agents know about a brand, on one page. */
export function ContextPage({ workspace, brand, strategy, files, channels }: { workspace: Workspace; brand: Brand; strategy: Strategy | null; files: FileRow[]; channels: number }) {
  const about = brand.about || strategy?.about;
  const site = brand.website?.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
  return (
    <>
      <Head title="Context"><Link className="btn" href="/strategy">{strategy ? "Edit strategy" : "Make a strategy"}</Link></Head>
      <div className="page mid context">
        <section className="section">
          <div className="between top"><div className="actions"><span className="tile-mark" aria-hidden>{workspace.name.slice(0, 1).toUpperCase()}</span><h2 className="big">{workspace.name}</h2></div>
            <Link className="btn ghost icon small" href="/settings/brand-voice#about" aria-label="Edit the description" title="Edit the description"><Icon name="write" size={16} /></Link></div>
          <div className="chips">
            {site && <a className="tag plain" href={brand.website!} target="_blank" rel="noreferrer">{site}</a>}
            {strategy && <Link className="tag plain" href="/strategy">{plural(strategy.perWeek, "post")} a week</Link>}
            <Link className="tag plain" href="/channels">{channels ? plural(channels, "channel") : "No channels yet"}</Link>
          </div>
          <p className="muted read">{about || "Nothing here yet. Share a link or a few words and WePosted writes the first version of these files."}</p>
        </section>
        <section className="section">
          <h2>Topics <span className="meta num">{workspace.pillars.length || ""}</span></h2>
          <div className="files">
            {workspace.pillars.map((p) => <Link key={p} className="file" href="/settings/pillars" title={p}><span className="clip">{p}</span></Link>)}
            <Link className="file add" href="/settings/pillars"><Icon name="plus" size={14} />Add topic</Link>
          </div>
        </section>
        <section className="section">
          <h2>Files <span className="meta num">{files.length}</span></h2>
          <div className="files">{files.map((f) => (
            <Link key={f.name} className={`file${f.empty ? " blank" : ""}`} href={`/context/${slug(f.name)}`} title={f.empty ? `${f.about}. Empty` : f.about}><Icon name="file" size={16} /><span className="mono clip">{f.name}</span>{f.empty && <span className="sr">, empty</span>}{f.waiting && <><i className="dot" aria-hidden /><span className="sr">, not approved</span></>}</Link>
          ))}</div>
          {files.some((f) => f.waiting) && <p className="meta"><i className="dot" aria-hidden /> Shows a strategy you haven&apos;t approved. The agents follow it once you do. <Link className="link" href="/strategy">Read it</Link></p>}
        </section>
        <Instructions initial={brand.instructions} />
      </div>
    </>
  );
}

function Instructions({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const save = useAutosave<{ instructions: string }>(async (patch) => { await api("PATCH", "/brand", patch); });
  const toast = useToast();
  return (
    <section className="section" id="instructions">
      <div className="between"><div><label htmlFor="general"><h2>General instructions</h2></label><p className="meta">Every agent follows these, on every channel. A channel&apos;s own rules win where they differ.</p></div>
        {save.state === "failed" ? <button type="button" className="link err" onClick={() => save.flush().catch((e) => toast(messageOf(e), true))}>Not saved. Try again</button> : save.state !== "saved" && <span className="meta" role="status">{SAVE_TEXT[save.state]}</span>}</div>
      <textarea id="general" maxLength={2000} value={text} placeholder={"One per line, such as:\nNever mention prices\nWrite \"open source\", not \"open-source\""} onChange={(e) => { setText(e.target.value); save.change({ instructions: e.target.value }); }} />
    </section>
  );
}

/** One file, to read. It is changed on the page its contents come from. */
export function FilePage({ file: f }: { file: ContextFile }) {
  return (
    <>
      <Head title={<span className="actions"><Icon name="file" size={16} /><span className="mono">{f.name}</span></span>} meta={f.waiting ? "Not approved yet" : undefined}>
        {!f.empty && <a className="btn ghost" download={f.name} href={`data:text/markdown;charset=utf-8,${encodeURIComponent(f.markdown)}`}>Download</a>}
        <Link className="btn" href={f.edit}>Edit</Link>
      </Head>
      <div className="page">
        <article className="paper">
          <Markdown text={f.markdown} levels />
          {f.empty && <p className="muted">Nothing here yet. {f.name === "learned-from-edits.md" ? "Once you've changed and approved three posts, WePosted looks for what your changes have in common." : `This file is for ${f.about[0].toLowerCase()}${f.about.slice(1)}.`}</p>}
        </article>
        {f.waiting && <p className="meta">Part of this comes from a strategy you haven&apos;t approved. The agents follow it once you do. <Link className="link" href="/strategy">Read the strategy</Link></p>}
        <p className="meta"><Link className="link quiet" href="/context">All files</Link></p>
      </div>
    </>
  );
}
