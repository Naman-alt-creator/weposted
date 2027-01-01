"use client";
// Analytics, Site audit: the SEO and GEO agents' last checks as one number, how it moved, and what is behind it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { shapeOf, type Area } from "@/core/site-score";
import { api } from "./api";
import { ScoreLine } from "./charts";
import { useAction } from "./feedback";
import { date, plural } from "./format";
import { Glyph, Icon } from "./icons";
import { AI_LEVELS, Score, tone } from "./score";
import { change, Problem } from "./search-agents";
import type { Geo, Seo, SeoCheck } from "./types";

const host = (url: string) => { try { return new URL(url).host.replace(/^www\./, ""); } catch { return url; } };
const Fact = ({ name, value, unit, children }: { name: string; value: string | number; unit?: string; children: React.ReactNode }) => <div><span className="meta">{name}</span><p><b className="num">{value}</b>{unit && <span className="muted">{unit}</span>}</p><span className="meta">{children}</span></div>;

export function SiteAudit({ seo, geo, timezone }: { seo: Seo; geo: Geo; timezone: string }) {
  const [link, setLink] = useState(seo.link);
  const { busy, run } = useAction();
  const router = useRouter();
  const c = seo.check;
  const check = () => run("check", async () => { await api("POST", "/seo/check", { link: c?.link ?? link }); router.refresh(); });
  const speed = () => run("speed", async () => { await api("POST", "/seo/speed", {}); router.refresh(); });
  if (!c) return (
    <form className="section narrow" onSubmit={(e) => { e.preventDefault(); check(); }}>
      <div><h2>Check your website</h2><p className="muted">You get a score, and what to fix first. It reads up to {seo.pages} pages, changes nothing and uses no AI drafts.</p></div>
      <div className="field"><label htmlFor="site">Your website</label><input id="site" inputMode="url" autoCapitalize="off" spellCheck={false} required maxLength={500} placeholder="yourcompany.com" value={link} onChange={(e) => setLink(e.target.value)} /></div>
      <div className="actions"><button className="btn primary" disabled={!!busy || !link.trim()}>{busy ? "Reading your site…" : "Check my site"}</button></div>
    </form>
  );
  const read = c.pages.length, known = read + c.more, better = c.before ? c.score - c.before.score : 0;
  const first = c.areas.find((a) => a.issues.length)?.id;
  const more: Partial<Record<Area, React.ReactNode>> = { technical: <Files c={c} />, speed: <Speed seo={seo} timezone={timezone} test={speed} busy={busy} />, sharing: <Shared c={c} /> };
  return (
    <>
      <section className="verdict" aria-label="Site audit">
        <div className="verdict-now">
          <div><h2>{host(c.link)}</h2><p className="shape" data-tone={tone(c.score / 100)}>{shapeOf(c.score)}</p></div>
          <Score big value={c.score} label={`Score ${c.score} out of 100`} />
          <div className="actions"><button type="button" className="btn" disabled={!!busy} onClick={check}>{busy === "check" ? "Reading your site…" : "Check again"}</button><span className="meta">{date(c.checkedAt, timezone)}, {c.more ? `${read} of ${known} pages, one from each part of the site first` : `all ${plural(read, "page")} it knows of`}{better !== 0 && `, ${Math.abs(better)} ${better > 0 ? "higher" : "lower"} than the time before`}</span></div>
        </div>
        <div className="verdict-past"><h3>Score over time</h3>{seo.scores.length > 1 ? <ScoreLine points={seo.scores.map((s) => ({ value: s.score, name: date(s.at, timezone) }))} /> : <p className="muted">The line starts with the second check. The SEO agent {seo.every === "off" ? "checks when you ask it to" : "checks by itself"}.</p>}</div>
      </section>
      <section className="facts" aria-label="In numbers">
        <Fact name="Clean pages" value={c.clean} unit={` of ${read}`}>Nothing found on them</Fact>
        <Fact name="To fix" value={c.fix}>{c.improve ? `And ${c.improve} that could be better` : "Nothing else could be better"}</Fact>
        <Fact name="Response time" value={c.ms ?? "–"} unit={c.ms === undefined ? undefined : " ms"}>{c.ms === undefined ? "Measured at the next check" : "A typical page, from our server"}</Fact>
      </section>
      <section className="section">
        <div className="between"><h2>What it checked</h2><div className="actions wide-gap"><Link className="link quiet" href="/agents/seo">Open the SEO agent</Link>{c.issues.length > 0 && <Link className="link quiet" href="/agents/code">See what the Coding agent can fix</Link>}</div></div>
        <div className="folds">
          {c.areas.map((a) => { const all = a.passed.length + a.issues.length; return (
            <Fold key={a.id} name={a.name} open={a.id === first} said={a.issues.length ? `${plural(a.issues.length, "check")} found something` : all > 1 ? `All ${all} right` : "Nothing to fix"} score={<Score bare value={a.passed.length} of={all} />}>
              {a.issues.length > 0 && <div className="cards">{c.issues.filter((i) => a.issues.includes(i.id)).map((i) => <Problem key={i.id} issue={i} />)}</div>}
              {more[a.id]}
              {a.passed.length > 0 && <ul className="right">{a.passed.map((p) => <li key={p}><Icon name="check" size={16} />{p}</li>)}</ul>}
            </Fold>); })}
          <Fold name="AI visibility" said={!geo.check ? "Not checked yet" : geo.check.asked ? `Named in ${geo.check.named} of ${plural(geo.check.asked, "answer")}` : "No questions asked yet"} score={geo.check?.asked ? <Score bare levels={AI_LEVELS} value={geo.check.score} /> : null}><Ai geo={geo} timezone={timezone} /></Fold>
        </div>
      </section>
      <p className="meta read">The score starts at 100. Each problem to fix takes off 4 to 12, and each one that could be better 1 to 4, depending on how many pages have it. If search engines can&apos;t show your front page, it stays at 40 or less.</p>
    </>
  );
}

const Fold = ({ name, said, score, open, children }: { name: string; said: string; score: React.ReactNode; open?: boolean; children: React.ReactNode }) => (
  <details className="fold" open={open}><summary><h3>{name}</h3><span className="muted grow">{said}</span>{score}<Icon name="down" size={16} /></summary><div>{children}</div></details>
);

function Files({ c }: { c: SeoCheck }) {
  if (!c.files) return null;
  const list = [["robots.txt", "Tells search and AI crawlers what they may read", c.files.robots], ["sitemap.xml", "Lists your pages, so new ones are found sooner", c.sitemap !== null], ["llms.txt", "An overview for AI assistants. Few of them say they use it, so it's optional", c.files.llms]] as const;
  return <div className="part"><h4>Files crawlers look for</h4><ul className="lines">{list.map(([name, what, there]) => <li key={name}><div><span className="grow two"><b className="mono">/{name}</b><span className="meta">{what}</span></span><span className={there ? "ok" : "muted"}>{there ? "Found" : "Not there"}</span></div></li>)}</ul></div>;
}

const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
/** The limits are Google's own for each number: good, and poor from the second one. */
const TIMES = [["main", "Main content shows", sec, [2500, 4000]], ["first", "Something shows", sec, [1800, 3000]], ["blocked", "Page can't be used", (n: number) => `${n} ms`, [200, 600]], ["shift", "Layout moves", (n: number) => String(n), [0.1, 0.25]]] as const;
function Speed({ seo, timezone, test, busy }: { seo: Seo; timezone: string; test: () => void; busy: string | null }) {
  const { speed, arrive } = seo.check!;
  return (
    <>
      {speed ? <div className="part"><div className="between"><div><h4>Your home page for a visitor</h4><p className="meta">Google Lighthouse, {date(speed.at, timezone)}</p></div>{seo.canTestSpeed && <button type="button" className="btn small" disabled={!!busy} onClick={test}>{busy === "speed" ? "Testing, up to a minute…" : "Test again"}</button>}</div>
        <div className="pair roomy">{([["On a phone", speed.phone], ["On a computer", speed.computer]] as const).map(([name, r]) => (
          <div key={name} className="section"><div className="between"><b>{name}</b><Score value={r.score} label={`${name}: ${r.score} out of 100`} levels={[0.9, 0.5]} /></div>
            <dl className="lines">{TIMES.map(([id, what, show, [good, poor]]) => { const n = r[id], t = n <= good ? "good" : n < poor ? "fair" : "poor"; return <div key={id}><dt className="grow">{what}</dt><dd className="num level" data-tone={t}>{show(n)}<span className="sr">, {t}</span></dd></div>; })}</dl></div>
        ))}</div></div>
        : seo.canTestSpeed && <div className="part"><div className="between"><div><h4>How fast it is for a visitor</h4><p className="muted">Google opens your home page on a phone and on a computer, and times it.</p></div><button type="button" className="btn" disabled={!!busy} onClick={test}>{busy === "speed" ? "Testing, up to a minute…" : "Test the speed"}</button></div></div>}
      {arrive && <div className="part"><h4>How fast your pages answer</h4><ul className="share">{([["Within 0.8 seconds", arrive[0]], ["Within 1.8 seconds", arrive[1]], ["Slower", arrive[2]]] as const).map(([name, n]) => <li key={name}><span>{name}</span><span className="bar" aria-hidden><span style={{ width: `${(n / Math.max(1, arrive[0] + arrive[1] + arrive[2])) * 100}%` }} /></span><span className="num meta">{n}</span></li>)}</ul></div>}
    </>
  );
}

/** The home page as a link in someone's feed. */
function Shared({ c }: { c: SeoCheck }) {
  const [gone, setGone] = useState(false);
  const f = c.front;
  if (!f) return null;
  return (
    <div className="pair roomy">
      <div className="part"><h4>Your home page as a link</h4>
        <div className="unfurl">{f.image && !gone
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={f.image} alt="" referrerPolicy="no-referrer" loading="lazy" onError={() => setGone(true)} /> : <p className="muted">{f.image ? "The picture didn't load here" : "No picture"}</p>}
          <div><span className="meta">{host(c.link)}</span><b>{f.title || "No title"}</b>{f.description && <span className="muted">{f.description}</span>}</div></div>
        {f.card !== "summary_large_image" && f.image && <p className="meta">X shows a small picture. A twitter:card tag set to summary_large_image makes it large.</p>}</div>
      <div className="part"><h4>Profiles it links to</h4>{f.profiles.length ? <ul className="lines">{f.profiles.map((p) => <li key={p.id}><a href={p.url} target="_blank" rel="noreferrer"><Glyph id={p.id} name={p.name} size="s" /><span className="grow">{p.name}</span><Icon name="external" size={14} /></a></li>)}</ul> : <p className="muted">None found. Links to your profiles tell search engines and AI which accounts are yours.</p>}</div>
    </div>
  );
}

function Ai({ geo, timezone }: { geo: Geo; timezone: string }) {
  const g = geo.check;
  if (!g) return <div className="part"><p className="muted">The GEO agent asks an AI what your buyers would ask, and shows whether it names you.</p><div><Link className="btn" href="/agents/geo">Open the GEO agent</Link></div></div>;
  return (
    <>
      <div className="between"><p className="muted">{g.asked > 0 && <>Scores {g.score} of 100, and your site was a source for {g.linked}.{g.before && ` ${change(g.score, g.before.score)} since ${date(g.before.checkedAt, timezone)}.`} </>}Checked {date(g.checkedAt, timezone)}.</p><Link className="link quiet" href="/agents/geo">Open the GEO agent</Link></div>
      {geo.share.length > 1 && <div className="part"><h4>Who the answers name</h4><ul className="share">{geo.share.map((x) => <li key={x.name} data-you={x.you || undefined}><span className="clip">{x.name}{x.you && " (you)"}</span><span className="bar" aria-hidden><span style={{ width: `${(x.answers / Math.max(1, g.asked)) * 100}%` }} /></span><span className="num meta">{x.answers}</span></li>)}</ul></div>}
      {g.readers && <div className="part"><h4>AI crawlers that may read your site</h4><ul className="lines">{g.readers.map((r) => <li key={r.id}><div><span className="grow two"><b>{r.name}</b><span className="meta">{r.what}</span></span><span className={r.allowed ? "ok" : "err"}>{r.allowed ? "Allowed" : "Blocked"}</span></div></li>)}</ul></div>}
    </>
  );
}
