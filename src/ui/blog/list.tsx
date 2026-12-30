"use client";
import { useEffect, useState } from "react";
import { stageOf, type BlogPost, type Stage } from "@/core/blog-shared";
import { useAction } from "@/ui/feedback";
import { Head } from "@/ui/head";
import { Icon } from "@/ui/icons";
import { arrows } from "@/ui/tabs";
import { act } from "./act";
import s from "./blog.module.css";

type Row = Pick<BlogPost, "id" | "title" | "topic" | "status" | "publishedAt" | "updatedAt">;
const TABS = [["scheduled", "Coming up"], ["live", "Published"], ["draft", "Drafts"]] as const satisfies [Stage, string][];
const NONE: Record<Stage, [string, string]> = {
  scheduled: ["Nothing is planned", "Open a draft and press Schedule. It shows up here with its time, and goes out by itself."],
  live: ["Nothing is published yet", "When a post goes out, it shows up here and on the blog."],
  draft: ["No drafts", "Start a new post. Only you can see it until you publish it."],
};

const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const far = (iso: string, now: number) => { const n = Math.round((day(new Date(iso)) - day(new Date(now))) / 86400_000); return n <= 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`; };
const ago = (iso: string, now: number) => { const m = Math.round((now - Date.parse(iso)) / 60_000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }); };

export function PostList({ posts }: { posts: Row[] }) {
  // Times are in the writer's own time zone, which only the browser knows.
  const [now, setNow] = useState(0);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const [picked, setPicked] = useState<Stage | null>(null);
  const { busy, run } = useAction();
  const at = now || Date.now(), of = (st: Stage) => posts.filter((p) => stageOf(p, at) === st);
  const groups: Record<Stage, Row[]> = {
    scheduled: of("scheduled").sort((a, b) => a.publishedAt!.localeCompare(b.publishedAt!)), live: of("live").sort((a, b) => b.publishedAt!.localeCompare(a.publishedAt!)), draft: of("draft").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  };
  const tab = picked ?? (groups.scheduled.length ? "scheduled" : groups.draft.length || !groups.live.length ? "draft" : "live"), rows = groups[tab];
  const create = () => run("new", async () => { window.location.assign(`/blog-editor/${(await act({ do: "create" })).id}`); await new Promise(() => {}); });
  const fresh = <button type="button" className="btn primary" disabled={!!busy} onClick={create}><Icon name="plus" size={16} />{busy ? "Opening…" : "New post"}</button>;
  const when = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <>
      <Head title="Blog"><a className="btn" href="/blog" target="_blank">View blog</a>{fresh}</Head>
      <div className="page wide">
        <div className="tabs" role="tablist" aria-label="Posts" onKeyDown={arrows}>{TABS.map(([st, name]) => <button key={st} type="button" role="tab" aria-selected={tab === st} tabIndex={tab === st ? 0 : -1} onClick={() => setPicked(st)}>{name}<span className="meta num">{groups[st].length}</span></button>)}</div>
        {rows.length ? (
          // Plain links on purpose: leaving a post that isn't saved then always asks first.
          <ul className={s.posts}>{rows.map((p) => (
            <li key={p.id}><a href={`/blog-editor/${p.id}`}>
              <span className={s.when}>{!now ? <span>&nbsp;</span> : tab === "draft" ? <span className="muted">Edited {ago(p.updatedAt, now)}</span> : <><span>{when(p.publishedAt!)}</span>{tab === "scheduled" && <span className="muted">{far(p.publishedAt!, now)}</span>}</>}</span>
              <b>{p.title || "Untitled post"}</b>{p.topic && <span className="meta">{p.topic}</span>}
            </a></li>
          ))}</ul>
        ) : <div className="empty"><b>{NONE[tab][0]}</b><p>{NONE[tab][1]}</p></div>}
      </div>
    </>
  );
}
