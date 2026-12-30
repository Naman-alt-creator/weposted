"use client";
// Analytics, Site audit: the SEO and GEO agents' last checks as one number and what is behind it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { shapeOf, type Area } from "@/core/site-score";
import { api } from "./api";
import { useAction } from "./feedback";
import { date, plural } from "./format";
import { Icon } from "./icons";
import { Problem } from "./search-agents";
import type { Geo, Seo, SeoCheck } from "./types";

type Tab = "health" | Area | "ai";
const host = (url: string) => { try { return new URL(url).host; } catch { return url; } };
const tone = (share: number) => (share >= 0.9 ? "good" : share >= 0.7 ? "fair" : "poor");

function Ring({ value, of = 100, label, small }: { value: number; of?: number; label: string; small?: boolean }) {
  const share = of ? value / of : 0;
  return (
    <span className={`ring${small ? " small" : ""}`} data-tone={tone(share)} role="img" aria-label={label}>
      <svg viewBox="0 0 100 100" aria-hidden><circle cx="50" cy="50" r="45" pathLength="100" /><circle className="on" cx="50" cy="50" r="45" pathLength="100" strokeDasharray={`${share * 100} 100`} visibility={share ? undefined : "hidden"} /></svg>
      <b className="num" aria-hidden>{of === 100 ? value : `${value}/${of}`}</b>
    </span>
  );
}
const Fact = ({ name, value, unit, children }: { name: string; value: string | number; unit?: string; children: React.ReactNode }) => <div><span className="meta">{name}</span><p><b className="num">{value}</b>{unit && <span className="muted">{unit}</span>}</p><span className="meta">{children}</span></div>;

export function SiteAudit({ seo, geo, timezone }: { seo: Seo; geo: Geo; timezone: string }) {
  const [link, setLink] = useState(seo.link);
  const [tab, setTab] = useState<Tab>("health");
  const { busy, run } = useAction();
  const router = useRouter();
  const c = seo.check;
  const check = () => run("check", async () => { await api("POST", "/seo/check", { link: c?.link ?? link }); router.refresh(); });
  if (!c) return (
    <form className="section narrow" onSubmit={(e) => { e.preventDefault(); check(); }}>
      <div><h2>Check your website</h2><p className="muted">You get a score, and what to fix first. It reads up to 50 pages, changes nothing and uses no AI drafts.</p></div>
      <div className="field"><label htmlFor="site">Your website</label><input id="site" inputMode="url" autoCapitalize="off" spellCheck={false} required maxLength={500} placeholder="yourcompany.com" value={link} onChange={(e) => setLink(e.target.value)} /></div>
      <div className="actions"><button className="btn primary" disabled={!!busy || !link.trim()}>{busy ? "Reading your site…" : "Check my site"}</button></div>
    </form>
  );
  const read = c.pages.length, known = read + c.more, better = c.before ? c.score - c.before.score : 0;
  const tabs: [Tab, string, number | null][] = [["health", "Health", null], ...c.areas.map((a): [Tab, string, number] => [a.id, a.name, a.issues.length]), ["ai", "AI visibility", null]];
  const area = c.areas.find((a) => a.id === tab);
  return (
    <>
      <section className="audit" aria-label="Site audit">
        <div className="audit-top">
          <h2>{host(c.link)}</h2>
          <Ring value={c.score} label={`Score ${c.score} out of 100`} />
          <p className="shape" data-tone={tone(c.score / 100)}>{shapeOf(c.score)}</p>
          <div className="actions"><span className={`tag plain${c.issues.length ? " warn" : " ok"}`}>{c.issues.length ? `${plural(c.issues.length, "issue")} found` : "No issues found"}</span><span className="meta">Checked {date(c.checkedAt, timezone)}{better !== 0 && `, ${Math.abs(better)} ${better > 0 ? "higher" : "lower"} than the time before`}</span></div>
          <button type="button" className="btn small" disabled={!!busy} onClick={check}>{busy ? "Reading your site…" : "Check again"}</button>
        </div>
        <div className="facts">
          <Fact name="Clean pages" value={c.clean} unit={` of ${read}`}>No check found anything on them</Fact>
          <Fact name="To fix" value={c.fix}>{c.improve ? `And ${c.improve} that could be better` : "Nothing else could be better"}</Fact>
          <Fact name="Response time" value={c.ms ?? "–"} unit={c.ms === undefined ? undefined : " ms"}>{c.ms === undefined ? "Measured at the next check" : "A typical page, from our server"}</Fact>
          <Fact name="Pages read" value={`${Math.max(1, Math.floor((read / Math.max(1, known)) * 100))}%`}>{read} of {plural(known, "known page")}</Fact>
        </div>
      </section>
      <div className="chips" role="group" aria-label="Part of the audit">{tabs.map(([id, name, n]) => <button key={id} type="button" className="chip round" aria-pressed={tab === id} onClick={() => setTab(id)}>{name}{n !== null && <span className="num muted">{n}</span>}</button>)}</div>
      {tab === "health" && <Health c={c} open={setTab} />}
      {area && <section className="section">
        <div className="area"><Ring small value={area.passed.length} of={area.passed.length + area.issues.length} label={`${area.passed.length} of ${area.passed.length + area.issues.length} checks right`} /><div><h2>{area.name}</h2><p className="muted">{area.issues.length ? `${plural(area.issues.length, "check")} found something.` : "Every check is right."}</p></div></div>
        {area.issues.length > 0 && <div className="cards">{c.issues.filter((i) => area.issues.includes(i.id)).map((i) => <Problem key={i.id} issue={i} />)}</div>}
        <Right list={area.passed} />
      </section>}
      {tab === "ai" && <Ai geo={geo} timezone={timezone} />}
    </>
  );
}

const Right = ({ list }: { list: string[] }) => list.length > 0 && <ul className="right">{list.map((p) => <li key={p}><Icon name="check" size={16} />{p}</li>)}</ul>;

function Health({ c, open }: { c: SeoCheck; open: (t: Tab) => void }) {
  return (
    <section className="section">
      <div className="areas">{c.areas.map((a) => { const all = a.passed.length + a.issues.length; return <button key={a.id} type="button" className="area card press" onClick={() => open(a.id)}><Ring small value={a.passed.length} of={all} label="" /><span><b>{a.name}</b><span className="meta">{a.passed.length} of {plural(all, "check")} right</span></span></button>; })}</div>
      {c.issues.length > 0 ? <><div className="between"><h2>{c.issues.length > 2 ? "Start with these two" : "What to fix"}</h2><Link className="link" href="/agents/seo">Open the SEO agent</Link></div><div className="cards">{c.issues.slice(0, 2).map((i) => <Problem key={i.id} issue={i} />)}</div></> : <p className="muted">Nothing to fix on the pages it read.</p>}
      <p className="meta">The score starts at 100. Each problem to fix takes off 4 to 12, and each one that could be better 1 to 4, depending on how many pages have it. If search engines can&apos;t show your front page, it stays at 40 or less.</p>
    </section>
  );
}

function Ai({ geo, timezone }: { geo: Geo; timezone: string }) {
  const g = geo.check;
  if (!g) return <div className="empty"><b>Not checked yet</b><p>The GEO agent asks an AI what your buyers would ask, and shows whether it names you.</p><Link className="btn primary" href="/agents/geo">Open the GEO agent</Link></div>;
  const allowed = g.readers?.filter((r) => r.allowed).length ?? 0;
  return (
    <section className="section">
      <div className="between">
        <div className="area">{g.asked > 0 && <Ring small value={g.named} of={g.asked} label={`Named in ${g.named} of ${g.asked} answers`} />}<div><h2>AI visibility</h2><p className="muted">{g.asked ? `Named in ${g.named} of ${plural(g.asked, "answer")}, and a source for ${g.linked}.` : "No questions asked yet."} Checked {date(g.checkedAt, timezone)}.</p></div></div>
        <Link className="link" href="/agents/geo">Open the GEO agent</Link>
      </div>
      {geo.share.length > 1 && <ul className="share">{geo.share.map((x) => <li key={x.name} data-you={x.you || undefined}><span className="clip">{x.name}{x.you && " (you)"}</span><span className="bar" aria-hidden><span style={{ width: `${(x.answers / Math.max(1, g.asked)) * 100}%` }} /></span><span className="num meta">{x.answers}</span></li>)}</ul>}
      {g.readers && <><h3>{allowed} of {g.readers.length} AI crawlers may read your site</h3><div className="files wide">{g.readers.map((r) => <div key={r.id} className="file"><Icon name={r.allowed ? "check" : "close"} size={16} /><span className="grow"><b>{r.name}</b><span className="meta">{r.what}</span></span><span className={r.allowed ? "meta" : "meta err"}>{r.allowed ? "Allowed" : "Blocked"}</span></div>)}</div></>}
    </section>
  );
}
