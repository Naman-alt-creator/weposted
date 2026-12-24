import type { Metadata } from "next";
import Link from "next/link";
import { load } from "@/server/page";
import { date, nameOf } from "@/ui/format";
import { Head } from "@/ui/head";
import { Glyph } from "@/ui/icons";
import { PostMenu } from "@/ui/post-menu";
import type { Platforms, PostSummary, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Drafts" };

/** The text after the title or first line, without Markdown marks. */
const excerpt = (p: PostSummary) => {
  const lines = p.body.split("\n").map((l) => l.replace(/^(#+|>|-)\s*|\*\*/g, "").trim()).filter(Boolean);
  const title = nameOf(p).replace(/[.…]+$/, "");
  return (lines[0]?.replace(/[.…]+$/, "").startsWith(title) ? lines.slice(1) : lines).join(" ");
};

export default async function DraftsPage({ searchParams }: { searchParams: Promise<{ all?: string; search?: string; before?: string }> }) {
  const q = await searchParams;
  const all = q.all === "1";
  const search = q.search?.slice(0, 200) || undefined;
  const before = q.before && !Number.isNaN(Date.parse(q.before)) ? new Date(q.before).toISOString() : undefined;
  const [{ posts, nextBefore }, { platforms }, { timezone }] = await Promise.all([
    load<{ posts: PostSummary[]; nextBefore: string | null }>("posts.list", { status: all ? undefined : "draft", search, before, limit: 20 }), load<Platforms>("platforms.list"), load<Workspace>("workspace.get"),
  ]);
  const href = (o: Record<string, string | undefined>) => `/drafts?${new URLSearchParams(Object.entries({ all: all ? "1" : undefined, search, ...o }).filter((e): e is [string, string] => !!e[1]))}`;
  const name = (id: string) => platforms.find((p) => p.id === id)?.name ?? id;
  return (
    <>
      <Head title="Drafts">
        <form action="/drafts" role="search" className="inline">{all && <input type="hidden" name="all" value="1" />}<input name="search" type="search" aria-label="Search your posts" placeholder="Search" defaultValue={search} /></form>
        <nav className="seg" aria-label="Show"><Link href={href({ all: undefined })} aria-current={!all ? "true" : undefined}>Drafts</Link><Link href={href({ all: "1" })} aria-current={all ? "true" : undefined}>Every post</Link></nav>
      </Head>
      <div className="page mid">
        {posts.length ? (
          <ul className="rows">
            {posts.map((p) => {
              const shown = [...new Set(p.versions.map((v) => v.platform))];
              return (
                <li className="row" key={p.id}>
                  <Link className="grow" href={`/compose/${p.id}`}><span className="clip" style={{ display: "block", fontWeight: 500 }}>{nameOf(p)}</span><span className="muted clip" style={{ display: "block" }}>{excerpt(p)}</span></Link>
                  {p.pillar && <span className="tag plain">{p.pillar}</span>}
                  {shown.length > 0 && <span className="glyphs" role="img" aria-label={shown.map(name).join(", ")}>{shown.slice(0, 6).map((id) => <Glyph key={id} id={id} name={name(id)} size="s" />)}</span>}
                  <span className="meta num">{date(p.updatedAt, timezone)}</span>
                  <PostMenu id={p.id} title={nameOf(p)} small />
                </li>
              );
            })}
          </ul>
        ) : <div className="empty"><b>{search ? "No posts match" : "You have no unfinished posts"}</b><p>{search ? "Try another word." : "Everything you start writing is kept here."}</p><Link className="btn primary" href="/compose">Write a post</Link></div>}
        {(before || nextBefore) && <div className="actions">{before && <Link className="btn" href={href({ before: undefined })}>Back to newest</Link>}{nextBefore && <Link className="btn" href={href({ before: nextBefore })}>Older posts</Link>}</div>}
      </div>
    </>
  );
}
