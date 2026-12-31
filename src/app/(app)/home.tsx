import Link from "next/link";
import { accessOf } from "@/core/plans";
import { load, viewer } from "@/server/page";
import { Feed } from "@/ui/feed";
import { compact, nameOf, plural, when } from "@/ui/format";
import { Head } from "@/ui/head";
import { Glyph, Icon } from "@/ui/icons";
import { Live } from "@/ui/live";
import { AI_LEVELS, Score } from "@/ui/score";
import type { Analysis, FeedRow, FileRow, Geo, Google, Home, Seo, Todo, Workspace } from "@/ui/types";

const GO: Record<Todo["kind"], [label: string, href: (t: Todo) => string]> = {
  failed: ["Fix it", (t) => `/compose/${t.postId}?version=${t.versionId}`],
  needs_action: ["Open", (t) => `/compose/${t.postId}?version=${t.versionId}`],
  reconnect: ["Reconnect", () => "/channels"],
  strategy: ["Add it", () => "/strategy"],
  approve_strategy: ["Read", () => "/strategy"],
  connect: ["Connect", () => "/channels"],
  plan_week: ["Plan it", () => "/week"],
};
const DOCS = ["product-information.md", "brand-voice.md", "competitors.md", "marketing-strategy.md", "content-strategy.md"];

/** The dashboard: what WePosted is doing right now, what only the person can do, the company's documents and numbers, and the Agents Feed. */
export async function HomeView() {
  const [{ user, caller }, home, { timezone }, { analysis }, { items }, { files }, seo, geo, google] = await Promise.all([
    viewer(), load<Home>("home.get"), load<Workspace>("workspace.get"), load<{ analysis: Analysis | null }>("analysis.get"), load<{ items: FeedRow[] }>("feed.list"),
    load<{ files: FileRow[] }>("files.list"), load<Seo>("seo.get"), load<Geo>("geo.get"), load<Google>("google.get"),
  ]);
  const planned = Boolean((await accessOf(caller.workspaceId!)).plan);
  const first = user.name?.trim().split(/\s+/)[0];
  const [next] = home.upcoming;
  // One line for a post, with every channel it goes to at that time.
  const soon = home.upcoming.filter((v, i, all) => all.findIndex((x) => x.postId === v.postId && x.scheduledAt === v.scheduledAt) === i).slice(0, 4).map((v) => home.upcoming.filter((x) => x.postId === v.postId && x.scheduledAt === v.scheduledAt));
  const docs = DOCS.flatMap((name) => files.find((f) => f.name === name) ?? []);
  const c = seo.check, g = geo.check, visits = google.numbers?.visits;
  // Its own card says the same while there is nothing else to show.
  const todo = home.todo.filter((t) => t.kind !== "strategy" || items.length > 0);
  return (
    <>
      <Head title={first ? `Welcome, ${first}.` : "Welcome."} />
      <div className="page wide dash">
        {analysis && <Live initial={analysis} timezone={timezone} planned={planned} />}
        <aside className="glance" aria-label="Company and analytics">
          <section className="section"><div className="between"><h2>Company</h2><Link className="link quiet meta" href="/context">All files</Link></div>
            <ul className="lines">{docs.map((f) => <li key={f.name}><Link href={`/context/${f.name.replace(/\.md$/, "")}`}><Icon name="file" size={16} /><span className="clip grow">{f.title}</span><span className="meta">{f.empty ? analysis?.running ? "Writing" : "Empty" : f.waiting ? "Not approved" : ""}</span></Link></li>)}</ul></section>
          <section className="section"><div className="between"><h2>Analytics</h2><Link className="link quiet meta" href="/analytics">Open</Link></div>
            <dl className="lines">
              <div><div className="grow"><dt>SEO</dt><dd>{c ? `${c.fix} to fix, ${c.improve} to improve on ${plural(c.pages.length, "page")}` : "Not checked yet"}</dd></div>{c && <Score value={c.score} label={`SEO score ${c.score} out of 100`} />}</div>
              {g?.asked ? g.by.map((b) => <div key={b.name}><div className="grow"><dt>{b.name}</dt><dd>Names you in {b.named} of {plural(b.asked, "answer")}</dd></div><Score levels={AI_LEVELS} value={b.score} label={`${b.name} visibility ${b.score} out of 100`} /></div>)
                : <div><div className="grow"><dt>AI answers</dt><dd>{geo.asks.length ? `${geo.asks.join(", ")} not asked yet` : "Needs an AI key on the server"}</dd></div></div>}
              {(google.available || google.connected) && <div><div className="grow"><dt>Visits</dt><dd>{visits ? "Last 28 days, from Google Analytics" : "Google Analytics isn't connected"}</dd></div>{visits ? <b className="num">{compact(visits.sessions)}</b> : <Link className="btn small" href="/analytics?tab=traffic">Connect</Link>}</div>}
            </dl></section>
        </aside>
        {todo.length > 0 && !analysis?.running && <section className="section"><h2 className="sr">Needs you</h2>{todo.length === 1 ? todo.map((t) => { const [label, href] = GO[t.kind]; return (
            <div key={t.kind} className="banner"><span><b>{t.title}</b>{t.detail && <><br /><span className="muted">{t.detail}</span></>}</span><Link className="btn" href={href(t)}>{label}<span className="sr">: {t.title}</span></Link></div>
          ); }) : <ul className="cards needs">{todo.map((t, i) => { const [label, href] = GO[t.kind]; return (
            <li key={`${t.kind}${t.versionId ?? t.platform ?? i}`} className="card"><div><h3>{t.title}</h3>{t.detail && <p className="muted">{t.detail}</p>}</div><Link className="btn small" href={href(t)}>{label}<span className="sr">: {t.title}</span></Link></li>
          ); })}</ul>}</section>}
        <Feed items={items} timezone={timezone} running={Boolean(analysis?.running)}>
          {!analysis && !docs.some((f) => !f.empty) ? <div className="empty"><b>Give WePosted your website</b><p>It reads your public pages, writes your strategy and checks your site. Then your agents start drafting.</p><Link className="btn primary" href="/strategy">Add your website</Link></div>
            : !planned ? <div className="empty"><b>Your agents are ready to start</b><p>With a plan they draft posts, articles, replies and site fixes from your strategy, every day. You approve what goes out.</p><Link className="btn primary" href="/settings/plan">Choose a plan</Link></div>
            : <div className="empty"><b>Nothing to read right now</b><p>{next ? `The next post goes out ${when(next.scheduledAt!, timezone)} on ${next.platformName}. ` : ""}Your agents put new drafts here as they finish them.</p></div>}
        </Feed>
        {soon.length > 0 && <section className="section"><div className="between"><h2>Coming up</h2><Link className="link quiet meta" href="/calendar">Calendar</Link></div>
          <ul className="lines">{soon.map((vs) => { const [v] = vs; return <li key={v.id}><Link href={`/compose/${v.postId}?version=${v.id}`}><span className="glyphs" role="img" aria-label={vs.map((x) => x.platformName).join(", ")}>{vs.slice(0, 5).map((x) => <Glyph key={x.id} id={x.platform} name={x.platformName} size="s" />)}</span><span className="clip grow">{nameOf({ title: v.postTitle, body: v.content.text || v.content.parts[0] })}</span><span className="meta">{when(v.scheduledAt!, timezone)}</span></Link></li>; })}</ul></section>}
      </div>
    </>
  );
}
