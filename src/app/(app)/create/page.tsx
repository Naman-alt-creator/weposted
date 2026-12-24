import type { Metadata } from "next";
import Link from "next/link";
import { load } from "@/server/page";
import { date, dayName, isDay, nameOf, needsPerson, STATUS } from "@/ui/format";
import { Glyph } from "@/ui/icons";
import { PostMenu } from "@/ui/post-menu";
import { Start } from "@/ui/start";
import type { Platforms, PostSummary, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Create" };
const FILTERS = [["", "All"], ["draft", "Drafts"], ["scheduled", "Scheduled"], ["published", "Published"], ["needs_action", "Needs you"], ["failed", "Failed"]];

/** The text after the title or first line, without Markdown marks. */
const excerpt = (p: PostSummary) => {
  const lines = p.body.split("\n").map((l) => l.replace(/^(#+|>|-)\s*|\*\*/g, "").trim()).filter(Boolean);
  const title = nameOf(p).replace(/[.…]+$/, "");
  return (lines[0]?.replace(/[.…]+$/, "").startsWith(title) ? lines.slice(1) : lines).join(" ");
};

export default async function CreatePage({ searchParams }: { searchParams: Promise<{ status?: string; search?: string; before?: string; on?: string }> }) {
  const q = await searchParams;
  const status = FILTERS.some(([id]) => id && id === q.status) ? q.status : undefined;
  const search = q.search?.slice(0, 200) || undefined;
  const before = q.before && !Number.isNaN(Date.parse(q.before)) ? new Date(q.before).toISOString() : undefined;
  const on = isDay(q.on) ? q.on : undefined;
  const [{ posts, nextBefore }, { platforms }, { timezone }] = await Promise.all([
    load<{ posts: PostSummary[]; nextBefore: string | null }>("posts.list", { status, search, before, limit: 20 }), load<Platforms>("platforms.list"), load<Workspace>("workspace.get"),
  ]);
  const href = (o: Record<string, string | undefined>) => `/create?${new URLSearchParams(Object.entries({ status, search, ...o }).filter((e): e is [string, string] => !!e[1]))}`;
  const name = (id: string) => platforms.find((p) => p.id === id)?.name ?? id;
  return (
    <>
      <div className="head"><h1>{on ? `Write something for ${dayName(on)}` : "What do you want to say?"}</h1></div>
      <Start on={on} />
      <section className="section">
        <h2>Your posts</h2>
        <div className="filters">
          <nav className="switch" aria-label="Filter posts">{FILTERS.map(([id, label]) => <Link key={label} href={href({ status: id })} aria-current={(status ?? "") === id ? "true" : undefined}>{label}</Link>)}</nav>
          <form action="/create" role="search" className="inline">{status && <input type="hidden" name="status" value={status} />}<input name="search" aria-label="Search your posts" placeholder="Search" defaultValue={search} /><button className="btn">Search</button></form>
        </div>
        {posts.length ? (
          <ul className="rows">
            {posts.map((p) => {
              const shown = [...new Map(p.versions.map((v) => [v.platform, v])).values()];
              const worst = p.versions.find((v) => needsPerson(v.status)) ?? p.versions.find((v) => v.status === "publishing") ?? p.versions.find((v) => v.status === "scheduled") ?? p.versions.find((v) => v.status === "published");
              return (
                <li className="row entry-row" key={p.id}>
                  <Link className="grow" href={`/create/${p.id}`}><span className="title clip" style={{ display: "block" }}>{nameOf(p)}</span><span className="muted clip" style={{ display: "block" }}>{excerpt(p)}</span></Link>
                  <span className="actions" style={{ gap: 2, flexWrap: "nowrap" }} aria-label={shown.map((v) => name(v.platform)).join(", ")} role="img">{shown.slice(0, 6).map((v) => <Glyph key={v.id} id={v.platform} name={name(v.platform)} bare />)}{shown.length > 6 && <span className="meta">+{shown.length - 6}</span>}</span>
                  <span className={`meta${worst && needsPerson(worst.status) ? " alert" : ""}`}>{STATUS[worst?.status ?? "draft"]}</span>
                  <span className="meta">{date(p.updatedAt, timezone)}</span>
                  <PostMenu id={p.id} title={nameOf(p)} />
                </li>
              );
            })}
          </ul>
        ) : <p className="empty">{status || search ? "No posts match. Try another filter or search." : "Everything you write is kept here, so you can come back to it or use it again."}</p>}
        {(before || nextBefore) && <div className="actions">{before && <Link className="btn" href={href({ before: undefined })}>Back to newest</Link>}{nextBefore && <Link className="btn" href={href({ before: nextBefore })}>Older posts</Link>}</div>}
      </section>
    </>
  );
}
