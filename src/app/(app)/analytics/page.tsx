import type { Metadata } from "next";
import Link from "next/link";
import { load } from "@/server/page";
import { Comparison, Followers } from "@/ui/charts";
import { compact, date, percent, WEEKDAYS } from "@/ui/format";
import { Glyph } from "@/ui/icons";
import type { BestTimes, Overview, Platforms, TopPost, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Analytics" };
const RANGES = [7, 30, 90, 365];
const SORTS = { engagements: "Most engagement", impressions: "Most views", engagementRate: "Best rate", recent: "Newest" } as const;

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string; sort?: string }> }) {
  const q = await searchParams;
  const days = RANGES.includes(Number(q.days)) ? Number(q.days) : 30;
  const sort = q.sort && q.sort in SORTS ? (q.sort as keyof typeof SORTS) : "engagements";
  const [overview, posts, { platforms }, { timezone }] = await Promise.all([load<Overview>("analytics.overview", { days }), load<TopPost[]>("analytics.posts", { days, sort, limit: 10 }), load<Platforms>("platforms.list"), load<Workspace>("workspace.get")]);
  const name = (id: string) => platforms.find((p) => p.id === id)?.name ?? id;
  const measurable = overview.platforms.filter((p) => p.reports.length);
  const times = await Promise.all(measurable.map((p) => load<BestTimes>("analytics.best_times", { platform: p.platform })));
  const t = overview.totals;
  const engagement = [t.likes, t.comments, t.shares, t.saves].reduce<number | null>((a, b) => (a === null && b === null ? null : (a ?? 0) + (b ?? 0)), null);
  const followers = overview.followers.length ? overview.followers.reduce((n, f) => n + f.current, 0) : null;
  const href = (o: { days?: number; sort?: string }) => `/analytics?${new URLSearchParams({ days: String(o.days ?? days), sort: o.sort ?? sort })}`;
  return (
    <>
      <div className="head">
        <div><h1>Analytics</h1><p>Posts published through WePosted, with the latest numbers each platform reports.</p></div>
        <nav className="switch" aria-label="Period">{RANGES.map((d) => <Link key={d} href={href({ days: d })} scroll={false} aria-current={d === days ? "true" : undefined}>{d === 365 ? "1 year" : `${d} days`}</Link>)}</nav>
      </div>
      {!t.posts ? (
        <div className="card section"><h2>No posts in this period</h2><p className="muted">Numbers start arriving about an hour after your first post goes out. {days < 365 && <Link className="link" href={href({ days: 365 })}>Look at the last year</Link>}</p></div>
      ) : (
        <>
          <dl className="stats">
            {[["Posts", compact(t.posts)], ["Views", compact(t.impressions)], ["Engagement", compact(engagement)], ["Engagement rate", percent(t.engagementRate)], ["Followers", compact(followers)]].map(([label, value]) => <div className="stat" key={label}><dt className="muted">{label}</dt><dd><b>{value}</b></dd></div>)}
          </dl>
          <section className="section"><h2>Platforms compared</h2><Comparison rows={overview.platforms.map((p) => ({ id: p.platform, name: p.name, posts: p.posts, impressions: p.impressions, engagements: [p.likes, p.comments, p.shares, p.saves].reduce<number | null>((a, b) => (a === null && b === null ? null : (a ?? 0) + (b ?? 0)), null), engagementRate: p.engagementRate }))} /></section>
        </>
      )}
      {overview.followers.length > 0 && <section className="section"><h2>Followers</h2><Followers accounts={overview.followers.map((f) => ({ ...f, name: name(f.platform) }))} /></section>}
      {posts.length > 0 && (
        <section className="section">
          <div className="bar"><h2>Top posts</h2><nav className="switch" aria-label="Sort by">{Object.entries(SORTS).map(([id, label]) => <Link key={id} href={href({ sort: id })} scroll={false} aria-current={id === sort ? "true" : undefined}>{label}</Link>)}</nav></div>
          <div className="table" tabIndex={0} role="region" aria-label="Top posts"><table style={{ minWidth: 720 }}>
            <thead><tr><th>Post</th><th>Published</th><th className="n">Views</th><th className="n">Likes</th><th className="n">Comments</th><th className="n">Shares</th><th className="n">Rate</th></tr></thead>
            <tbody>{posts.map((p) => (
              <tr key={p.versionId}>
                <td style={{ maxWidth: 380 }}><Link className="inline" style={{ alignItems: "center" }} href={`/create/${p.postId}?version=${p.versionId}`}><span className="clip" style={{ order: 1 }}>{p.text || "Post without text"}</span><Glyph id={p.platform} name={name(p.platform)} /><span className="sr">{name(p.platform)}</span></Link></td>
                <td style={{ whiteSpace: "nowrap" }}>{date(p.publishedAt!, timezone)}</td><td className="n">{compact(p.impressions)}</td><td className="n">{compact(p.likes)}</td><td className="n">{compact(p.comments)}</td><td className="n">{compact(p.shares)}</td><td className="n">{percent(p.engagementRate)}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <p className="muted">A dash means the platform doesn&apos;t report that number, or it hasn&apos;t arrived yet.</p>
        </section>
      )}
      {times.length > 0 && (
        <section className="section"><h2>Best times to post</h2>
          <ul className="rows">{times.map((b) => (
            <li className="row" key={b.platform}><Glyph id={b.platform} name={name(b.platform)} /><span className="grow">{name(b.platform)}</span>
              <span className={b.enoughData ? "" : "muted"} style={{ textAlign: "right" }}>{b.enoughData ? b.times.slice(0, 3).map((x) => `${WEEKDAYS[x.weekday].slice(0, 3)} ${x.time}`).join(", ") : b.measuredPosts < b.neededPosts ? `${b.measuredPosts} of the ${b.neededPosts} measured posts needed` : "No time stands out yet"}</span></li>
          ))}</ul>
          <p className="muted">Based only on how your own posts did.</p>
        </section>
      )}
    </>
  );
}
