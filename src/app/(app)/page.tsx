import Link from "next/link";
import { load } from "@/server/page";
import { date, nameOf, plural, when } from "@/ui/format";
import { Glyph } from "@/ui/icons";
import { Start } from "@/ui/start";
import type { Home, Platforms, Workspace } from "@/ui/types";
import { VersionRow } from "@/ui/version-row";

export default async function HomePage() {
  const [home, { timezone }, { platforms }] = await Promise.all([load<Home>("home.get"), load<Workspace>("workspace.get"), load<Platforms>("platforms.list")]);
  const next = home.upcoming[0];
  // One row per post and time, however many platforms it goes to.
  const upcoming = [...Map.groupBy(home.upcoming, (v) => `${v.postId}|${v.scheduledAt}`).values()];
  const waiting = home.attention.length + home.expiredAccounts.length;
  const name = (id: string) => platforms.find((p) => p.id === id)?.name ?? id;
  const setup = [
    { done: home.setup.accountConnected, label: "Connect an account", href: "/settings" },
    { done: home.setup.voiceSet, label: "Describe your voice", href: "/settings/voice" },
    { done: home.setup.firstPost, label: "Write your first post", href: "/create" },
  ];
  return (
    <>
      <div className="head"><div>
        <h1>{next ? `Next up: ${when(next.scheduledAt!, timezone)}` : "Nothing is scheduled yet"}</h1>
        <p>{home.publishedThisWeek ? `${plural(home.publishedThisWeek, "post")} published in the last 7 days.` : "No posts published in the last 7 days."}</p>
      </div></div>
      <Start />
      <div className="cols">
        <div className="stack">
          {waiting > 0 && (
            <section className="section"><h2>Needs you</h2>
              <ul className="rows">
                {home.expiredAccounts.map((a) => (
                  <li key={a.id}><Link className="row" href="/settings"><Glyph id={a.platform} name={name(a.platform)} /><span className="grow"><span className="title">Reconnect {name(a.platform)}</span><br /><span className="muted">WePosted lost access to {a.handle}.</span></span><span className="meta alert">reconnect</span></Link></li>
                ))}
                {home.attention.map((v) => <VersionRow key={v.id} v={v} timezone={timezone} />)}
              </ul>
            </section>
          )}
          <section className="section">
            <div className="bar"><h2>Coming up</h2><Link className="link" href="/calendar">Open calendar</Link></div>
            {home.upcoming.length ? <ul className="rows">{upcoming.map((g) => <VersionRow key={g[0].id} v={g[0]} also={g.slice(1)} timezone={timezone} />)}</ul> : <p className="empty">Scheduled posts appear here in the order they go out.</p>}
          </section>
        </div>
        <div className="stack">
          {setup.some((s) => !s.done) && (
            <section className="section"><h2>Finish setting up</h2>
              <ul className="rows">{setup.map((s) => <li key={s.label} className="row"><span className="grow">{s.done ? <span className="muted">{s.label}</span> : <Link className="link" href={s.href}>{s.label}</Link>}</span><span className="meta">{s.done ? "done" : "to do"}</span></li>)}</ul>
            </section>
          )}
          <section className="section">
            <div className="bar"><h2>Drafts</h2><Link className="link" href="/create">See all posts</Link></div>
            {home.drafts.length ? (
              <ul className="rows">{home.drafts.map((d) => <li key={d.id}><Link className="row" href={`/create/${d.id}`}><span className="grow title clip">{nameOf(d)}</span><span className="meta">{date(d.updatedAt, timezone)}</span></Link></li>)}</ul>
            ) : <p className="empty">Anything you start and don&apos;t schedule stays here.</p>}
          </section>
        </div>
      </div>
    </>
  );
}
