import Link from "next/link";
import { changeOf } from "@/core/change";
import { addDays, compact, dayText, percent, plural, when } from "./format";
import { Head } from "./head";
import { Glyph } from "./icons";
import type { Summary } from "./types";
import { WeekTabs } from "./week-tabs";

const and = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);

/** How a finished week went, and what comes next. */
export function SummaryPage({ s }: { s: Summary }) {
  const change = changeOf(s.totals.impressions, s.previous?.impressions);
  const signed = (n: number, unit = "") => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}${unit}`;
  const none = (p: Summary["posts"][number]) => <span className="muted">{p.reports ? "Not yet" : "Not shared"}</span>;
  const next = s.next.needs ? null : s.next.state === "ready" ? ["This week is waiting for you", `${plural(s.next.posts, "post")} to read and approve.`, "Read this week"]
    : s.next.state === "none" ? ["This week isn't planned yet", "WePosted picks the ideas, writes the posts and chooses the times.", "Go to this week"] : null;
  return (
    <>
      <Head title="Week" meta={`${dayText(s.week)} – ${dayText(s.ends)}`}><WeekTabs week={s.week} current={s.current} /></Head>
      <div className="page mid"><div className="stack">
        {next && s.week === addDays(s.current, -7) && <div className="banner"><div><b>{next[0]}</b><br /><span className="muted">{next[1]}</span></div><Link className="btn small" href={`/week?week=${s.current}`}>{next[2]}</Link></div>}
        {!s.posts.length ? <div className="empty"><b>Nothing went out in this week</b><p>Once posts go out, you&apos;ll see here how they did.</p></div> : (
          <>
            <div className="kpis">
              <div className="kpi"><span>Posts published</span><b className="num">{s.originals}</b><span className="meta">{s.posts.length > s.originals ? `${s.posts.length} versions across your channels` : "One version each"}</span></div>
              <div className="kpi"><span>Impressions</span><b className="num">{compact(s.totals.impressions)}</b><span className="meta">{s.totals.impressions === null ? "Not reported" : change === null ? "Too little to compare with" : `${signed(change, "%")} on the week before`}</span></div>
              <div className="kpi"><span>Engagement rate</span><b className="num">{percent(s.totals.engagementRate)}</b><span className="meta">{s.totals.engagementRate === null ? "Not reported" : s.previous?.engagementRate != null ? `${percent(s.previous.engagementRate)} the week before` : "Nothing to compare with yet"}</span></div>
            </div>
            <div className="table" tabIndex={0} role="region" aria-label="Posts in this week"><table style={{ minWidth: 560 }}>
              <thead><tr><th>Post</th><th className="n">Impressions</th><th className="n">Engagement</th></tr></thead>
              <tbody>{s.posts.map((p) => (
                <tr key={p.versionId}><td style={{ maxWidth: 380 }}><span className="actions" style={{ flexWrap: "nowrap" }}><Glyph id={p.platform} name={p.platformName} size="s" /><span className="grow" style={{ minWidth: 0 }}><Link className="clip" style={{ display: "block", fontWeight: 500 }} href={`/compose/${p.postId}?version=${p.versionId}`}>{p.text || "Post without text"}</Link><span className="meta">{when(p.publishedAt!, s.timezone)}{p.versionId === s.best ? " · Most engagement" : ""}</span></span></span></td>
                  <td className="n">{p.impressions === null ? none(p) : compact(p.impressions)}</td><td className="n">{p.engagements === null ? none(p) : compact(p.engagements)}</td></tr>
              ))}</tbody></table></div>
            <p className="meta">Numbers as of Monday {dayText(addDays(s.week, 7))}, so weeks can be compared.{s.silent.length ? ` ${and(s.silent)} ${s.silent.length === 1 ? "doesn't" : "don't"} share numbers with apps.` : ""} <Link className="link" href="/analytics">See the latest numbers</Link></p>
          </>
        )}
        {s.missed > 0 && <div className="banner failed"><div><b>{plural(s.missed, "version")} didn&apos;t go out</b><br /><span className="muted">Fix {s.missed === 1 ? "it" : "them"} or try again from the list.</span></div><Link className="btn small" href="/calendar?view=list&list=attention">Open the list</Link></div>}
        {s.learned.length > 0 && <section className="section"><div className="between"><h2>Learned from your edits</h2><Link className="link" href="/settings/brand-voice#learned">Change these</Link></div><ul className="rows">{s.learned.map((r) => <li key={r} className="row">{r}</li>)}</ul></section>}
        <Link className="link" href={`/week?week=${addDays(s.week, -7)}`}>See the week before</Link>
      </div></div>
    </>
  );
}
