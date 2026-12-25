import Link from "next/link";
import { load, viewer } from "@/server/page";
import { nameOf, when } from "@/ui/format";
import { Head } from "@/ui/head";
import { Glyph, Icon } from "@/ui/icons";
import type { Home, Todo, Workspace } from "@/ui/types";

const GO: Record<Todo["kind"], [label: string, href: (t: Todo) => string]> = {
  failed: ["Fix it", (t) => `/compose/${t.postId}?version=${t.versionId}`],
  needs_action: ["Open", (t) => `/compose/${t.postId}?version=${t.versionId}`],
  reconnect: ["Reconnect", () => "/channels"],
  week: ["Read", () => "/week"],
  strategy: ["Start", () => "/strategy"],
  approve_strategy: ["Read", () => "/strategy"],
  connect: ["Connect", () => "/channels"],
  plan_week: ["Plan it", () => "/week"],
};

/** The first page: what needs the person, then what is coming and what was left unfinished. */
export async function HomeView() {
  const [{ user }, home, { timezone }] = await Promise.all([viewer(), load<Home>("home.get"), load<Workspace>("workspace.get")]);
  const first = user.name?.trim().split(/\s+/)[0];
  const [next] = home.upcoming;
  return (
    <>
      <Head title={first ? `Welcome, ${first}.` : "Welcome."} />
      <div className="page mid">
        <section className="section">
          <h2>To do</h2>
          {home.todo.length ? (
            <ul className="card flush rows">
              {home.todo.map((t, i) => { const [label, href] = GO[t.kind]; return (
                <li key={`${t.kind}${t.versionId ?? t.platform ?? i}`} className="row">
                  <span className="grow"><b className="title">{t.title}</b>{t.detail && <><br /><span className="muted">{t.detail}</span></>}</span>
                  <Link className={`btn small${i ? "" : " primary"}`} href={href(t)}>{label}<span className="sr">: {t.title}</span></Link>
                </li>
              ); })}
            </ul>
          ) : <div className="card"><p>Nothing needs you right now. {next ? <span className="muted">The next post goes out {when(next.scheduledAt!, timezone)} on {next.platformName}.</span> : <span className="muted">Nothing is scheduled either.</span>}</p></div>}
        </section>
        <div className="split">
          <section className="section">
            <div className="between"><h2>Coming up</h2>{next && <Link className="link quiet meta" href="/calendar">Calendar</Link>}</div>
            {next ? <ul className="rows">{home.upcoming.slice(0, 5).map((v) => <li key={v.id}><Link className="row" href={`/compose/${v.postId}?version=${v.id}`}><Glyph id={v.platform} name={v.platformName} size="s" /><span className="grow clip">{nameOf({ title: v.postTitle, body: v.content.text || v.content.parts[0] })}</span><span className="meta">{when(v.scheduledAt!, timezone)}</span></Link></li>)}</ul>
              : <p className="muted">Posts you approve show up here with their time.</p>}
          </section>
          <section className="section">
            <div className="between"><h2>Drafts</h2>{home.drafts.length > 0 && <Link className="link quiet meta" href="/drafts">All drafts</Link>}</div>
            {home.drafts.length ? <ul className="rows">{home.drafts.map((d) => <li key={d.id}><Link className="row" href={`/compose/${d.id}`}><span className="grow clip">{nameOf(d)}</span><Icon name="right" size={14} /></Link></li>)}</ul>
              : <p className="muted">Everything you start writing is kept here.</p>}
          </section>
        </div>
      </div>
    </>
  );
}
