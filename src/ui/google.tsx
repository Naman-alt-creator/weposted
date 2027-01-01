"use client";
// A brand's own numbers from Google: searches on the SEO page, visits on the Analytics page, visits from AI on the GEO page.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "./api";
import { ConfirmButton, Dialog, useAction } from "./feedback";
import { compact, date, dayText, percent, plural } from "./format";
import { EveryPick } from "./every";
import { Glyph, Icon } from "./icons";
import type { Google, GoogleResult } from "./types";

type From = "seo" | "analytics";
const short = (url: string) => { try { const u = new URL(url); return u.pathname === "/" ? "Front page" : u.pathname; } catch { return url === "/" ? "Front page" : url; } };
const siteName = (s: string) => s.replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/\/$/, "");
/** How something changed since the 28 days before. */
function Change({ now, before }: { now: number; before: number | null | undefined }) {
  if (!before) return <span className="meta">Nothing to compare with yet</span>;
  const d = Math.round((now / before - 1) * 100);
  return <span className={`meta ${d > 0 ? "ok" : d < 0 ? "err" : ""}`}>{d > 0 ? "+" : d < 0 ? "−" : ""}{Math.abs(d)}% vs the 28 days before</span>;
}
const Kpi = ({ name, value, children }: { name: string; value: string; children: React.ReactNode }) => <div className="kpi"><span>{name}</span><b className="num">{value}</b>{children}</div>;

function useConnect(from: From) {
  const { busy, run } = useAction();
  return { busy, run, connect: () => run("google", async () => { const { url } = await api<{ url: string }>("POST", "/google/connect", { from }); window.location.assign(url); await new Promise(() => {}); }) };
}

/** Offers the connection, or says what is wrong with it. Nothing when it works or this server can't offer it. */
function Offer({ google: g, from, title, text }: { google: Google; from: From; title: string; text: string }) {
  const { busy, connect } = useConnect(from);
  if (!g.available) return null;
  return (
    <div className={`banner${g.expired ? " failed" : ""}`}><span><b>{g.expired ? "WePosted lost access to Google" : title}</b><br /><span className="muted">{g.expired ? "Connect it again to get new numbers." : text}</span></span>
      <button type="button" className={g.expired ? "btn primary" : "btn"} disabled={!!busy} onClick={connect}>{busy ? "Opening Google…" : g.expired ? "Connect again" : from === "analytics" ? "Connect Analytics" : "Connect Search Console"}</button></div>
  );
}

/** Which site and property belong to this brand. */
function Choose({ google: g, onClose }: { google: Google; onClose: () => void }) {
  const [site, setSite] = useState(g.site), [property, setProperty] = useState(g.property);
  const { busy, run } = useAction(), router = useRouter();
  return (
    <Dialog title="Which ones are yours?" onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); const d = e.currentTarget.closest("dialog"); run("choose", async () => { await api("PUT", "/google", { site, property }); d?.close(); router.refresh(); }); }}>
        {g.sites.length > 0 && <div className="field"><label htmlFor="g-site">Search Console site</label><select id="g-site" value={site} onChange={(e) => setSite(e.target.value)}><option value="">None</option>{g.sites.map((s) => <option key={s} value={s}>{siteName(s)}{s.startsWith("sc-domain:") ? " (whole domain)" : ""}</option>)}</select></div>}
        {g.properties.length > 0 && <div className="field"><label htmlFor="g-property">Analytics property</label><select id="g-property" value={property} onChange={(e) => setProperty(e.target.value)}><option value="">None</option>{g.properties.map((p) => <option key={p.id} value={p.id}>{p.name}{p.account && p.account !== p.name ? ` (${p.account})` : ""}</option>)}</select></div>}
        <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button className="btn primary" disabled={!!busy}>{busy ? "Reading the numbers…" : "Save"}</button></div>
      </form>
    </Dialog>
  );
}

function Tools({ google: g, choose }: { google: Google; choose: () => void }) {
  const { busy, run } = useAction(), router = useRouter();
  return (
    <div className="actions">
      <button type="button" className="btn small" disabled={!!busy || g.expired} onClick={() => run("refresh", async () => { await api("POST", "/google/check"); router.refresh(); })}>{busy ? "Reading…" : "Refresh"}</button>
      <button type="button" className="btn small" onClick={choose}>Choose another</button>
      <ConfirmButton className="btn small ghost" title="Disconnect Google?" body="WePosted deletes its access and these numbers. Nothing changes in Search Console or Analytics." confirm="Disconnect" action={async () => { await api("DELETE", "/google"); router.refresh(); }}>Disconnect</ConfirmButton>
    </div>
  );
}

/** What came back from Google's sign-in, said once. */
export function GoogleReturn({ result, google: g }: { result: GoogleResult; google: Google }) {
  const [choosing, setChoosing] = useState(result.google === "choose" && g.connected);
  const router = useRouter();
  useEffect(() => { if (!result.google) return; const u = new URL(window.location.href); u.searchParams.delete("google"); u.searchParams.delete("message"); window.history.replaceState(null, "", u); }, [result.google]);
  if (!result.google) return null;
  const failed = result.google === "failed";
  return (
    <>
      {!choosing && <div role="status" className={`banner${failed ? " failed" : ""}`}>{failed ? `Google wasn't connected. ${(result.message ?? "").slice(0, 300)}` : result.google === "cancelled" ? "Google wasn't connected because the sign-in was cancelled." : "Google is connected."}</div>}
      {choosing && <Choose google={g} onClose={() => { setChoosing(false); router.refresh(); }} />}
    </>
  );
}

/** Pages that get fewer clicks than they did, and whether the Writer agent takes them on by itself. */
function Falling({ google: g, pages }: { google: Google; pages: NonNullable<NonNullable<NonNullable<Google["numbers"]>["search"]>["falling"]> }) {
  const { allowed, every } = g.refresh;
  if (!pages.length && !allowed) return null;
  return (
    <div className="section">
      <div className="between"><div><h3>Losing clicks</h3><p className="meta">{pages.length ? "These pages got at least 30% fewer clicks than in the 28 days before." : "No page lost many clicks in these 28 days."}</p></div>
        {allowed ? <EveryPick key={every} agent="refresh" every={every} label="Writes a new version of one" /> : <p className="meta">On Pro, new versions are written for you. <Link className="link" href="/settings/plan">See plans</Link></p>}</div>
      {pages.length > 0 && <div className="cards">{pages.map((p) => (
        <article key={p.name} className="card"><a className="mono clip" href={p.name} target="_blank" rel="noreferrer" title={p.name}>{short(p.name)}</a><p className="meta">{plural(p.clicks, "click")}, down from {compact(p.before)}. Position {p.position}</p>
          <div className="actions"><Link className="btn small" href={`/agents/writer?${new URLSearchParams({ page: p.name })}`}>Write a new version<span className="sr">: {short(p.name)}</span></Link></div></article>))}</div>}
    </div>
  );
}

export function SearchNumbers({ google: g, timezone }: { google: Google; timezone: string }) {
  const [choosing, setChoosing] = useState(false);
  const s = g.numbers?.search;
  if (!g.connected) return <Offer google={g} from="seo" title="See what people search before they find you" text="Connect Google Search Console. WePosted can only read it." />;
  return (
    <section className="section">
      <div className="between"><div><h2>In Google search</h2><p className="meta">{g.site ? siteName(g.site) : "No Search Console site picked"}{s && `, ${dayText(s.from)} to ${dayText(s.to)}`}{g.checkedAt && `. Read ${date(g.checkedAt, timezone)}`}</p></div><Tools google={g} choose={() => setChoosing(true)} /></div>
      <Offer google={{ ...g, available: g.available && g.expired }} from="seo" title="" text="" />
      {g.numbers?.problems.map((p) => <p key={p} className="err">{p}</p>)}
      {!g.site ? <div className="empty"><b>Which site is yours?</b><p>None of the sites in your Search Console match this brand&apos;s website.</p><button type="button" className="btn primary" onClick={() => setChoosing(true)}>Pick a site</button></div>
        : s && s.impressions === 0 ? <p className="muted">Google hasn&apos;t shown this site in search in these 28 days. New sites can take a few weeks.</p>
        : s && <>
          <div className="kpis">
            <Kpi name="Clicks" value={compact(s.clicks)}><Change now={s.clicks} before={s.before?.clicks} /></Kpi>
            <Kpi name="Times shown" value={compact(s.impressions)}><Change now={s.impressions} before={s.before?.impressions} /></Kpi>
            <Kpi name="Average position" value={s.position === null ? "–" : String(s.position)}><span className="meta">1 is the first result</span></Kpi>
          </div>
          <p className="meta">People opened it {percent(s.ctr)} of the times it was shown.</p>
          <Falling google={g} pages={s.falling ?? []} />
          {s.near.length > 0 && <div className="section"><div><h3>Almost at the top</h3><p className="meta">Google already shows you for these, below the first few results. A better page can move them up.</p></div>
            <div className="cards">{s.near.map((n) => (
              <article key={n.name} className="card"><div><h3>{n.name}</h3><p className="meta">Position {n.position}, shown {compact(n.impressions)} times, {plural(n.clicks, "click")}</p></div>
                <a className="mono clip" href={n.page} target="_blank" rel="noreferrer" title={n.page}>{short(n.page)}</a>
                <div className="actions"><Link className="btn small" href={`/agents/writer?${new URLSearchParams({ for: n.name, page: n.page })}`}>Improve this page</Link><Link className="btn small ghost" href={`/agents/writer?${new URLSearchParams({ for: n.name })}`}>Write a new one</Link></div>
              </article>))}</div></div>}
          {s.quiet.length > 0 && <div className="section"><div><h3>Shown often, hardly opened</h3><p className="meta">Fewer than 1 in 100 people who see these open them. A clearer title and description can help. “Titles and descriptions” below starts with these.</p></div>
            <div className="cards">{s.quiet.map((p) => <article key={p.name} className="card"><a className="mono clip" href={p.name} target="_blank" rel="noreferrer" title={p.name}>{short(p.name)}</a><p className="meta">Shown {compact(p.impressions)} times, {plural(p.clicks, "click")}, position {p.position}</p></article>)}</div></div>}
          <div className="table" tabIndex={0} role="region" aria-label="Top searches"><table style={{ minWidth: 520 }}>
            <thead><tr><th>Top searches</th><th className="n">Clicks</th><th className="n">Shown</th><th className="n">Position</th></tr></thead>
            <tbody>{s.queries.map((q) => <tr key={q.name}><td>{q.name}</td><td className="n">{compact(q.clicks)}</td><td className="n">{compact(q.impressions)}</td><td className="n">{q.position}</td></tr>)}</tbody></table></div>
          <p className="meta">Google leaves out searches made by very few people, so these don&apos;t add up to the total.</p>
        </>}
      {choosing && <Choose google={g} onClose={() => setChoosing(false)} />}
    </section>
  );
}

/** The search numbers in short, next to the visits. The SEO page has the rest. */
export function SearchTotals({ google: g }: { google: Google }) {
  const s = g.numbers?.search;
  if (!g.site) return <Offer google={{ ...g, expired: false }} from="seo" title="See what people search before they find you" text="Connect Google Search Console. WePosted can only read it." />;
  return s ? (
    <section className="section">
      <div className="between"><div><h2>In Google search</h2><p className="meta">{siteName(g.site)}, {dayText(s.from)} to {dayText(s.to)}</p></div><Link className="link" href="/agents/seo">See the searches</Link></div>
      <div className="kpis">
        <Kpi name="Clicks" value={compact(s.clicks)}><Change now={s.clicks} before={s.before?.clicks} /></Kpi>
        <Kpi name="Times shown" value={compact(s.impressions)}><Change now={s.impressions} before={s.before?.impressions} /></Kpi>
        <Kpi name="Average position" value={s.position === null ? "–" : String(s.position)}><span className="meta">1 is the first result</span></Kpi>
      </div>
      <p className="meta">People opened it {percent(s.ctr)} of the times it was shown.</p>
    </section>
  ) : null;
}

const SITES: Record<string, string> = { linkedin: "LinkedIn", x: "X", instagram: "Instagram", youtube: "YouTube", tiktok: "TikTok", threads: "Threads", facebook: "Facebook", reddit: "Reddit", pinterest: "Pinterest" };
const SAY: Record<string, string> = { "Organic Search": "Search", Direct: "Typed or saved address", "Organic Social": "Social posts", Referral: "Links on other sites", Unassigned: "Not known", "Organic Video": "Videos", "Organic Shopping": "Shopping sites" };
export function Visits({ google: g, timezone }: { google: Google; timezone: string }) {
  const [choosing, setChoosing] = useState(false);
  const v = g.numbers?.visits;
  if (!g.properties.length) return <Offer google={{ ...g, expired: false }} from="analytics" title="See which posts bring people to your website" text="Connect Google Analytics. WePosted can only read it. If Google says it hasn't verified this app, press the small link in the red box to go on. The blue button cancels." />;
  return (
    <section className="section">
      <div className="between"><div><h2>Visits to your website</h2><p className="meta">{g.properties.find((p) => p.id === g.property)?.name ?? "No Analytics property picked"}{v && `, ${dayText(v.from)} to ${dayText(v.to)}`}{g.checkedAt && `. Read ${date(g.checkedAt, timezone)}`}</p></div><Tools google={g} choose={() => setChoosing(true)} /></div>
      <Offer google={{ ...g, available: g.available && g.expired }} from="analytics" title="" text="" />
      {g.numbers?.problems.map((p) => <p key={p} className="err">{p}</p>)}
      {!g.property ? <div className="empty"><b>Which property is yours?</b><p>None of your Analytics properties match this brand&apos;s website.</p><button type="button" className="btn primary" onClick={() => setChoosing(true)}>Pick a property</button></div>
        : v && !v.sessions ? <p className="muted">Analytics counted no visits in these 28 days.</p>
        : v && <>
          <div className="kpis">
            <Kpi name="Visits" value={compact(v.sessions)}><Change now={v.sessions} before={v.before} /></Kpi>
            <Kpi name="From search" value={compact(of(v.channels, "Organic Search"))}><Change now={of(v.channels, "Organic Search")} before={v.channels.find((c) => c.name === "Organic Search")?.before} /></Kpi>
            <Kpi name="From social networks" value={compact(sum(v.social))}><span className="meta">{Math.round(sum(v.social) / v.sessions * 100)}% of all visits</span></Kpi>
          </div>
          <FromAi google={g} />
          <div className="cards">
            {v.social.length > 0 && <article className="card"><h3>Social networks</h3><Bars rows={v.social.map((s) => ({ name: SITES[s.name], sessions: s.sessions, icon: s.name }))} /></article>}
            <article className="card"><h3>How people arrive</h3><Bars rows={v.channels.slice(0, 6).map((c) => ({ name: SAY[c.name] ?? c.name, sessions: c.sessions }))} /></article>
            {v.landing.length > 0 && <article className="card"><h3>Pages search leads to</h3><Bars rows={v.landing.slice(0, 6).map((l) => ({ name: short(l.name), sessions: l.sessions }))} /></article>}
          </div>
          <p className="meta">Visits from phone apps often arrive without saying where from, so social is usually higher than this.</p>
        </>}
      {choosing && <Choose google={g} onClose={() => setChoosing(false)} />}
    </section>
  );
}
const of = (list: { name: string; sessions: number }[], name: string) => list.find((c) => c.name === name)?.sessions ?? 0;
const sum = (list: { sessions: number }[]) => list.reduce((n, x) => n + x.sessions, 0);
function Bars({ rows }: { rows: { name: string; sessions: number; icon?: string }[] }) {
  const most = Math.max(1, ...rows.map((r) => r.sessions));
  return <ul className="bars">{rows.map((r) => <li key={r.name}><span className="between"><span className="actions clip">{r.icon && <Glyph id={r.icon} name={r.name} size="s" />}<span className="clip" title={r.name}>{r.name}</span></span><span className="num">{compact(r.sessions)}</span></span><span className="meter"><i style={{ width: `${r.sessions / most * 100}%` }} /></span></li>)}</ul>;
}

/** Whether being named by an AI also brings people. */
export function FromAi({ google: g }: { google: Google }) {
  const v = g.numbers?.visits;
  if (!v) return null;
  return <p className="lead actions"><Icon name="chart" size={16} />{v.ai.length ? <span><b>{plural(sum(v.ai), "visit")} from AI assistants</b> in 28 days: {v.ai.map((a) => `${a.name} ${a.sessions}`).join(", ")}.</span> : <span>Analytics saw no visits from AI assistants in these 28 days.</span>}</p>;
}
