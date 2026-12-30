import type { Metadata } from "next";
import Link from "next/link";
import { load } from "@/server/page";
import { BestTimes, ByChannel, Export, Followers, ViewsPerDay } from "@/ui/charts";
import { compact, date, dayKey, dayText, percent, plural } from "@/ui/format";
import { Head } from "@/ui/head";
import { Glyph, Icon } from "@/ui/icons";
import { Menu } from "@/ui/menu";
import { GoogleReturn, SearchTotals, Visits } from "@/ui/google";
import { SiteAudit } from "@/ui/site-audit";
import type { Geo, Google, GoogleResult, Overview, Platforms, Seo, TopPost, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Analytics" };
const RANGES = [[7, "7 days"], [30, "30 days"], [90, "90 days"], [365, "1 year"]] as const;
const TABS = [["site", "Site audit"], ["traffic", "Traffic"], ["social", "Social"]] as const;
type Query = { tab?: string; days?: string; platform?: string; all?: string } & GoogleResult;

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const tab = TABS.find(([id]) => id === q.tab)?.[0] ?? "site";
  return tab === "social" ? <Social q={q} /> : tab === "traffic" ? <Traffic q={q} /> : <Site />;
}

const Top = ({ tab, meta, children }: { tab: (typeof TABS)[number][0]; meta?: string; children?: React.ReactNode }) => (
  <>
    <Head title={<span className="actions"><Icon name="chart" size={18} />Analytics</span>} meta={meta}>{children}</Head>
    <nav className="tabs under-head" aria-label="Analytics">{TABS.map(([id, name]) => <Link key={id} href={`/analytics?tab=${id}`} aria-current={id === tab ? "page" : undefined}>{name}</Link>)}</nav>
  </>
);

async function Site() {
  const [seo, geo, { timezone }] = await Promise.all([load<Seo>("seo.get"), load<Geo>("geo.get"), load<Workspace>("workspace.get")]);
  return <><Top tab="site" meta={seo.check ? `Last checked ${date(seo.check.checkedAt, timezone)}` : undefined} /><div className="page wide"><SiteAudit seo={seo} geo={geo} timezone={timezone} /></div></>;
}

/** Google gives 28 days, so there is no choice of period here. */
async function Traffic({ q }: { q: Query }) {
  const [google, { timezone }] = await Promise.all([load<Google>("google.get"), load<Workspace>("workspace.get")]);
  return (
    <><Top tab="traffic" meta="Last 28 days, from Google" />
      <div className="page wide">
        <GoogleReturn result={{ google: q.google, message: q.message }} google={google} />
        {!google.available && !google.connected ? <div className="empty"><b>Google isn&apos;t set up on this server</b><p>Visits and searches come from Google Analytics and Search Console. docs/GOOGLE.md in the code shows how to turn them on.</p></div> : <><Visits google={google} timezone={timezone} /><SearchTotals google={google} /></>}
      </div></>
  );
}

async function Social({ q }: { q: Query }) {
  const [{ platforms }, { timezone }] = await Promise.all([load<Platforms>("platforms.list"), load<Workspace>("workspace.get")]);
  const [days] = RANGES.find(([d]) => d === Number(q.days)) ?? RANGES[1];
  const channel = platforms.find((p) => p.id === q.platform);
  const [o, posts] = await Promise.all([load<Overview>("analytics.overview", { days, platform: channel?.id }), load<TopPost[]>("analytics.posts", { days, platform: channel?.id, sort: "impressions", limit: 100 })]);
  const name = (id: string) => platforms.find((p) => p.id === id)?.name ?? id;
  const href = (n: { days?: number; platform?: string; all?: string }) => `/analytics?${new URLSearchParams(Object.entries({ tab: "social", days: String(n.days ?? days), platform: n.platform ?? channel?.id, all: n.all ?? q.all }).filter((e): e is [string, string] => !!e[1]))}`;
  const t = o.totals;
  const before = `vs previous ${days} days`;
  const change = o.previous?.impressions && t.impressions !== null ? Math.round((t.impressions / o.previous.impressions - 1) * 100) : null;
  const points = o.previous && o.previous.engagementRate !== null && t.engagementRate !== null ? Math.round((t.engagementRate - o.previous.engagementRate) * 10) / 10 : null;
  const signed = (n: number, unit: string) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}${unit}`;
  const tone = (n: number) => (n > 0 ? "ok" : n < 0 ? "err" : "muted");
  const gained = o.followers.length ? o.followers.reduce((n, f) => n + f.change, 0) : null;
  const shown = q.all ? posts : posts.slice(0, 5);
  // A channel that does share numbers just hasn't sent any for this post yet.
  const shares = (id: string) => Boolean(platforms.find((p) => p.id === id)?.metrics.length);
  const none = (p: (typeof posts)[number]) => <span className="muted">{shares(p.platform) && p.likes === null && p.comments === null ? "Not yet" : "Not shared"}</span>;
  return (
    <>
      <Top tab="social">
        <Menu align="end" label={<>{channel?.name ?? "All channels"}<Icon name="down" size={14} /></>}>{[{ id: "", name: "All channels" }, ...platforms.filter((p) => p.connected || p.id === channel?.id)].map((p) => <Link key={p.id} className="opt" aria-current={(channel?.id ?? "") === p.id || undefined} href={href({ platform: p.id })}>{p.id && <Glyph id={p.id} name={p.name} bare />}{p.name}</Link>)}</Menu>
        <nav className="seg" aria-label="Period">{RANGES.map(([d, label]) => <Link key={d} aria-current={d === days ? "true" : undefined} href={href({ days: d })}>{label}</Link>)}</nav>
        <Export name={`weposted-${days}-days`} rows={[["Published", "Channel", "Post", "Impressions", "Likes", "Comments", "Shares", "Saves", "Engagement rate %"], ...posts.map((p) => [p.publishedAt, name(p.platform), p.text, p.impressions, p.likes, p.comments, p.shares, p.saves, p.engagementRate])]} />
      </Top>
      <div className="page wide">
        <div className="kpis">
          <div className="kpi"><span>Impressions</span><b className="num">{compact(t.impressions)}</b><span className={`meta ${change === null ? "" : tone(change)}`}>{change === null ? "Nothing to compare with yet" : `${signed(change, "%")} ${before}`}</span></div>
          <div className="kpi"><span>Engagement rate</span><b className="num">{percent(t.engagementRate)}</b><span className={`meta ${points === null ? "" : tone(points)}`}>{points === null ? "Nothing to compare with yet" : `${signed(points, " pts")} ${before}`}</span></div>
          <div className="kpi"><span>Followers gained</span><b className="num">{gained === null ? "–" : signed(gained, "")}</b><span className="meta">{gained === null ? "Shown once a channel shares its followers" : `Across ${plural(o.followers.length, "channel")}`}</span></div>
          <div className="kpi"><span>Posts published</span><b className="num">{t.posts}</b><span className={`meta${t.failed ? " err" : ""}`}>{t.failed ? `${t.failed} had a failed try` : "None failed"}</span></div>
        </div>
        {!t.posts && !o.perDay.length ? (
          <div className="empty"><b>No posts in this period</b><p>Numbers start arriving about an hour after your first post goes out.</p><Link className="btn primary" href="/compose">Write a post</Link></div>
        ) : (
          <div className="charts">
            <section className="card"><div className="between"><h2>Impressions per day</h2>{o.perDay.length > 0 && <span className="meta">{dayText(o.perDay[0].day)} to {dayText(o.perDay.at(-1)!.day)}</span>}</div>{o.perDay.length ? <ViewsPerDay days={o.perDay} /> : <p className="muted">No impressions reported yet.</p>}</section>
            <section className="card"><div><h2>Best time to post</h2><p className="meta">{o.times.enoughData ? "A stronger colour means more engagement on your own posts" : "Based only on your own posts"}</p></div>
              {o.times.enoughData ? <BestTimes times={o.times} /> : <div className="section"><div className="meter" role="img" aria-label={`${o.times.measuredPosts} of ${o.times.neededPosts} posts`}><i style={{ width: `${(o.times.measuredPosts / o.times.neededPosts) * 100}%` }} /></div><p className="muted">{o.times.measuredPosts} of the {o.times.neededPosts} measured posts this needs. Until then any answer would be a guess.</p></div>}</section>
          </div>
        )}
        {posts.length > 0 && (
          <section className="section"><div className="between"><h2>Top posts</h2>{posts.length > 5 && <Link className="link" scroll={false} href={href({ all: q.all ? "" : "1" })}>{q.all ? "Show fewer" : "See all"}</Link>}</div>
            <div className="table" tabIndex={0} role="region" aria-label="Top posts"><table style={{ minWidth: 640 }}>
              <thead><tr><th>Post</th><th>Channel</th><th className="n">Impressions</th><th className="n">Engagement</th></tr></thead>
              <tbody>{shown.map((p) => (
                <tr key={p.versionId}><td style={{ maxWidth: 420 }}><Link className="clip" style={{ display: "block", fontWeight: 500 }} href={`/compose/${p.postId}?version=${p.versionId}`}>{p.text || "Post without text"}</Link><span className="meta">{dayText(dayKey(p.publishedAt!, timezone))}</span></td>
                  <td><span className="actions" style={{ flexWrap: "nowrap" }}><Glyph id={p.platform} name={name(p.platform)} size="s" />{name(p.platform)}</span></td><td className="n">{p.impressions === null ? none(p) : compact(p.impressions)}</td><td className="n">{p.engagementRate === null ? none(p) : percent(p.engagementRate)}</td></tr>
              ))}</tbody>
            </table></div></section>
        )}
        {!channel && t.posts > 0 && <section className="section"><div><h2>Topics</h2><p className="meta">{o.topics.enoughData ? "Engagement compared with your average post, over six months. WePosted leans on what does well when it looks for new ideas." : "Based only on your own posts"}</p></div>
          {o.topics.enoughData ? <ul className="rows">{o.topics.topics.map((x) => { const d = Math.round((x.score - 1) * 100); return <li key={x.topic} className="row"><span className="grow">{x.topic}<br /><span className="meta">{plural(x.posts, "post")}</span></span><span className={d >= 10 ? "ok" : d <= -10 ? "err" : "muted"}>{Math.abs(d) >= 10 ? `${Math.abs(d)}% ${d > 0 ? "above" : "below"} average` : "About average"}</span></li>; })}</ul>
            : <p className="muted">{o.topics.measuredPosts < o.topics.neededPosts ? `${o.topics.measuredPosts} of the ${o.topics.neededPosts} measured posts this needs.` : "This needs two topics with three measured posts each."}</p>}</section>}
        {!channel && o.platforms.length > 1 && <section className="section"><h2>By channel</h2><ByChannel rows={o.platforms.map((p) => ({ id: p.platform, name: p.name, posts: p.posts, impressions: p.impressions, engagementRate: p.engagementRate, waiting: shares(p.platform) && posts.every((x) => x.platform !== p.platform || (x.likes === null && x.comments === null)) }))} /></section>}
        {o.followers.length > 0 && <section className="section"><h2>Followers</h2><Followers accounts={o.followers.map((f) => ({ ...f, name: name(f.platform) }))} /></section>}
      </div>
    </>
  );
}
