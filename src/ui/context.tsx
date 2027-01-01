"use client";
import Link from "next/link";
import { useState } from "react";
import { api, messageOf } from "./api";
import { SAVE_TEXT, useAutosave } from "./editor/autosave";
import { anchor, Markdown } from "./editor/preview";
import { CopyButton, useToast } from "./feedback";
import { plural } from "./format";
import { Head } from "./head";
import { Icon } from "./icons";
import type { Brand, ContextFile, FileRow, Strategy, Workspace } from "./types";

const slug = (name: string) => name.replace(/\.md$/, "");

/** A name on the left, what it is about on the right. */
const Part = ({ title, count, help, id, children }: { title: string; count?: number; help?: React.ReactNode; id?: string; children: React.ReactNode }) => (
  <section className="aside-part" id={id}><div><h2>{title}{count ? <span className="meta num">{count}</span> : null}</h2>{help && <p className="meta">{help}</p>}</div><div className="section">{children}</div></section>
);

/** Everything the agents know about a brand, on one page. */
export function ContextPage({ workspace, brand, strategy, files, channels }: { workspace: Workspace; brand: Brand; strategy: Strategy | null; files: FileRow[]; channels: number }) {
  const about = brand.about || strategy?.about;
  const site = brand.website?.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
  const rivals = strategy?.rivals ?? [], topics = strategy?.topics ?? [];
  return (
    <>
      <Head title="Context" meta="What every agent reads before it writes"><Link className="btn" href="/strategy">{strategy ? "Edit strategy" : "Make a strategy"}</Link></Head>
      <div className="page mid context">
        <Part title={workspace.name} help={<Link className="link quiet" href="/settings/brand-voice#about">Edit the description</Link>}>
          <p className="read lead">{about || "Nothing here yet. Add your website and WePosted writes the first version of these files."}</p>
          <p className="meta between-dots">{site && <a href={brand.website!} target="_blank" rel="noreferrer">{site}</a>}{strategy?.category && <span>{strategy.category}</span>}{strategy && <Link href="/strategy">{plural(strategy.perWeek, "post")} a week</Link>}<Link href="/channels">{channels ? plural(channels, "channel") : "No channels yet"}</Link></p>
        </Part>
        <Part title="Files" count={files.length} help={files.some((f) => f.waiting) ? <><i className="dot" aria-hidden /> Shows a strategy you haven&apos;t approved. The agents follow it once you do. <Link className="link" href="/strategy">Read it</Link></> : "Written from your website and your settings. Open one to read it."}>
          <ul className="lines">{files.map((f) => (
            <li key={f.name}><Link className={f.empty ? "muted" : undefined} href={`/context/${slug(f.name)}`}><Icon name="file" size={16} /><span className="grow two"><b className="mono">{f.name}</b><span className="meta">{f.about}</span></span>{f.empty ? <span className="meta">Empty</span> : f.waiting && <><i className="dot" aria-hidden /><span className="sr">Not approved</span></>}</Link></li>
          ))}</ul>
        </Part>
        <Part title="Competitors" count={rivals.length} help="Who buyers compare you with. The agents know the difference, and name nobody unless you ask.">
          {rivals.length > 0 && <div className="pair roomy">{rivals.map((r) => <div key={r.name} className="rival"><b>{r.link ? <a href={r.link} target="_blank" rel="noreferrer">{r.name}<Icon name="external" size={14} /></a> : r.name}</b><p className="muted">{r.differs || r.about}</p>{r.price && <p className="meta">{r.price}</p>}</div>)}</div>}
          <div><Link className="btn small" href={strategy ? "/strategy#competitors" : "/strategy"}><Icon name="plus" size={14} />Add competitor</Link></div>
        </Part>
        <Part title="Topics" count={topics.length} help="What you keep coming back to.">
          <div className="chips">{topics.map((t) => <Link key={t.name} className="chip" href="/strategy#topics">{t.name}</Link>)}<Link className="chip add" href={strategy ? "/strategy#topics" : "/strategy"}><Icon name="plus" size={14} />Add topic</Link></div>
        </Part>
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
    <Part id="instructions" title="General instructions" help="Every agent follows these, on every channel. A channel's own rules win where they differ.">
      <textarea aria-label="General instructions" rows={5} maxLength={2000} value={text} placeholder={"One per line, such as:\nNever mention prices\nWrite \"open source\", not \"open-source\""} onChange={(e) => { setText(e.target.value); save.change({ instructions: e.target.value }); }} />
      {save.state === "failed" ? <button type="button" className="link err" onClick={() => save.flush().catch((e) => toast(messageOf(e), true))}>Not saved. Try again</button> : save.state !== "saved" && <span className="meta" role="status">{SAVE_TEXT[save.state]}</span>}
    </Part>
  );
}

/** One file, to read. It is changed on the page its contents come from. */
export function FilePage({ file: f }: { file: ContextFile }) {
  const parts = [...f.markdown.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  return (
    <>
      <Head title={f.title} meta={f.waiting ? "Not approved yet" : undefined}>
        {!f.empty && <><CopyButton className="btn" text={f.markdown} /><a className="btn" download={f.name} href={`data:text/markdown;charset=utf-8,${encodeURIComponent(f.markdown)}`}>Download</a></>}
        <Link className="btn primary" href={f.edit}>Edit</Link>
      </Head>
      <div className="page mid reader">
        <article className="paper">
          <p className="meta mono"><Link className="link quiet" href="/context">context</Link> / {f.name}</p>
          <Markdown text={f.markdown.replace(/^# .+\n+/, "")} levels />
          {f.empty && <p className="muted">Nothing here yet. {f.name === "learned-from-edits.md" ? "Once you've changed and approved three posts, WePosted looks for what your changes have in common." : `This file is for ${f.about[0].toLowerCase()}${f.about.slice(1)}.`}</p>}
          {f.waiting && <p className="meta">Part of this comes from a strategy you haven&apos;t approved. The agents follow it once you do. <Link className="link" href="/strategy">Read the strategy</Link></p>}
        </article>
        {parts.length > 2 && <nav className="outline" aria-label="In this file">{parts.map((p) => <a key={p} href={`#${anchor(p)}`}>{p}</a>)}</nav>}
      </div>
    </>
  );
}
