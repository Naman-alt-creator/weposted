"use client";
// The Agents Feed: what the agents made, one card each, to read, edit, approve or skip.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "./api";
import { CopyButton, useAction, useToast } from "./feedback";
import { when } from "./format";
import { AgentTile, Glyph, Icon } from "./icons";
import type { FeedRow, WeekApproval } from "./types";

const KINDS = [["post", "Posts"], ["article", "Articles"], ["thread", "Replies"], ["fix", "Site fixes"], ["pull", "Pull requests"]] as const;
const OPEN: Record<FeedRow["kind"], string> = { post: "Edit", article: "Read and edit", thread: "Edit", fix: "See all", pull: "See the changes" };
const OURS = ["seo", "geo", "writer", "code"] as const;
const isOurs = (id: string): id is (typeof OURS)[number] => (OURS as readonly string[]).includes(id);

export function Feed({ items, timezone, running, children }: { items: FeedRow[]; timezone: string; /** The first drafts are still on their way. */ running: boolean; /** Shown when there is nothing to read. */ children: React.ReactNode }) {
  const [only, setOnly] = useState<FeedRow["kind"] | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const list = items.filter((x) => !gone.includes(x.id)), writing = list.some((x) => x.state === "writing");
  // Drafts appear as they are finished. While the analysis runs, the terminal brings the page up to date.
  useEffect(() => { if (!writing) return; const t = setInterval(() => router.refresh(), 5000); return () => clearInterval(t); }, [writing, router]);
  const kinds = KINDS.filter(([k]) => list.some((x) => x.kind === k)), shown = list.filter((x) => !only || x.kind === only || !kinds.some(([k]) => k === only)), next = shown.find((x) => x.can.includes("approve"));
  const act = (x: FeedRow, what: "approve" | "use" | "done" | "skip") => run(`${what}:${x.id}`, async () => {
    const r = await api<Partial<WeekApproval>>("POST", `/feed/${what}`, { id: x.id });
    if (what === "approve") {
      toast(`Approved. It goes out ${when(r.moved?.[0]?.at ?? x.goes!, timezone)}.`);
      r.failed?.forEach((f) => toast(f.reason, true));
    }
    if (what === "use") toast("Writing it for your channels. It comes back here for your approval.");
    else if (!r.failed?.length) setGone((g) => [...g, x.id]);
    router.refresh();
  });
  return (
    <section className="section" aria-label="Agents Feed">
      <div><h2>Agents Feed <span className="meta num">{list.length || ""}</span></h2><p className="meta">Everything your agents draft lands here. Nothing goes out until you approve it.</p></div>
      {kinds.length > 1 && <div className="chips" role="group" aria-label="Show">{[[null, "All"] as const, ...kinds].map(([k, name]) => <button key={name} type="button" className="chip round" aria-pressed={only === k} onClick={() => setOnly(k)}>{name}{k && <span className="num muted">{list.filter((x) => x.kind === k).length}</span>}</button>)}</div>}
      {shown.length ? <div className="cards feed">{shown.map((x) => (
        <article className="card" key={x.id} data-state={x.state}>
          <header className="feed-by">
            {isOurs(x.agent) ? <AgentTile id={x.agent} size="s" /> : x.channels.length ? x.channels.map((c) => <Glyph key={c.id} id={c.id} name={c.name} size="s" />) : x.agent ? <Glyph id={x.agent} name={x.agentName} size="s" /> : null}
            <span className="grow clip">{x.channels.length > 1 && !isOurs(x.agent) ? <span className="sr">{x.agentName}</span> : x.agentName}</span>
            {(x.goes || x.where) && <span className="meta clip">{x.goes ? when(x.goes, timezone) : x.where}</span>}
          </header>
          <h3>{x.link ? <a href={x.link} target="_blank" rel="noreferrer">{x.title}<Icon name="external" size={14} /></a> : x.title}</h3>
          {x.state === "held" && <p><span className="tag plain warn">Set aside by the editor</span></p>}
          {x.state === "writing" ? <p className="muted" role="status">Writing it now</p> : x.text && <p className={x.state === "failed" ? "err" : "feed-text"}>{x.text}</p>}
          {x.kind === "fix" && x.copy && <pre className="terminal feed-copy" tabIndex={0} aria-label={`Text for ${x.title}`}>{x.copy}</pre>}
          <footer className="actions">
            {x.can.includes("approve") && <button type="button" className={x === next ? "btn small primary" : "btn small"} disabled={!!busy} onClick={() => act(x, "approve")}>{busy === `approve:${x.id}` ? "Approving…" : "Approve"}<span className="sr">: {x.title}</span></button>}
            {x.copy && <CopyButton text={x.copy}>{x.kind === "thread" ? "Copy reply" : "Copy"}<span className="sr">: {x.title}</span></CopyButton>}
            {x.can.includes("use") && <button type="button" className="btn small" disabled={!!busy} onClick={() => act(x, "use")}>{busy === `use:${x.id}` ? "Starting…" : "Use it anyway"}<span className="sr">: {x.title}</span></button>}
            {(x.state === "ready" || x.state === "held") && <Link className="btn small" href={x.href}>{x.state === "held" ? "Read and edit" : x.kind === "thread" && !x.copy ? "Draft a reply" : OPEN[x.kind]}<span className="sr">: {x.title}</span></Link>}
            {x.can.includes("done") && <button type="button" className="btn small" disabled={!!busy} onClick={() => act(x, "done")}>Mark done<span className="sr">: {x.title}</span></button>}
            {x.can.includes("skip") && <button type="button" className="btn small ghost" disabled={!!busy} onClick={() => act(x, "skip")}>Skip<span className="sr">: {x.title}</span></button>}
          </footer>
        </article>
      ))}</div> : running ? <div className="empty"><b>The first drafts are on their way</b><p>The agents start as soon as the strategy is written. You can close this page, they carry on.</p></div> : children}
    </section>
  );
}
