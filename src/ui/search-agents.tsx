"use client";
// The pages of the SEO and GEO agents.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SeoIssue } from "@/db/schema";
import { api } from "./api";
import { CopyButton, Dialog, useAction } from "./feedback";
import { date, plural } from "./format";
import { Head } from "./head";
import { AgentTile, Icon } from "./icons";
import { EveryPick } from "./every";
import { AI_LEVELS, Score } from "./score";
import { FromAi, GoogleReturn, SearchNumbers } from "./google";
import type { Geo, Google, GoogleResult, RivalRow, Seo, SeoCheck } from "./types";

const short = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
const path = (url: string) => { try { return new URL(url).pathname; } catch { return url; } };
const HEADS = ["title", "description", "same-title", "same-description", "long-title"];

/** The SEO agent looks at a site twice: for what is broken, and for what it leaves unanswered. */
export const SeoParts = ({ on }: { on: "site" | "answers" }) => <nav className="tabs" aria-label="What it checks"><Link href="/agents/seo" aria-current={on === "site" ? "page" : undefined}>Your site</Link><Link href="/agents/seo?part=answers" aria-current={on === "answers" ? "page" : undefined}>Answers on your pages</Link></nav>;

export function SeoPage({ seo, google, back, timezone }: { seo: Seo; google: Google; back: GoogleResult; timezone: string }) {
  const [link, setLink] = useState(seo.link);
  const [changing, setChanging] = useState(!seo.check);
  const { busy, run } = useAction();
  const router = useRouter();
  const c = seo.check;
  const check = (at: string) => run("check", async () => { await api("POST", "/seo/check", { link: at }); setChanging(false); router.refresh(); });
  return (
    <>
      <Head title={<span className="actions"><AgentTile id="seo" />SEO agent</span>} meta={c ? `${short(c.link)}, checked ${date(c.checkedAt, timezone)}` : undefined}>
        {c && !changing && <><button type="button" className="btn ghost" disabled={!!busy} onClick={() => setChanging(true)}>Change site</button><button type="button" className="btn primary" disabled={!!busy} onClick={() => check(c.link)}>{busy === "check" ? "Reading your site…" : "Check again"}</button></>}
      </Head>
      <div className="page mid">
        <SeoParts on="site" />
        {changing && <form className="section narrow" onSubmit={(e) => { e.preventDefault(); check(link); }}>
          <div className="field"><label htmlFor="site">Your website</label><input id="site" inputMode="url" autoCapitalize="off" spellCheck={false} required maxLength={500} placeholder="yourcompany.com" value={link} onChange={(e) => setLink(e.target.value)} />
            <span className="help">It reads up to {seo.pages} pages and lists what keeps people from finding them in search. It uses no AI drafts and changes nothing by itself.</span></div>
          <div className="actions">{c && <button type="button" className="btn" onClick={() => setChanging(false)}>Cancel</button>}<button className="btn primary" disabled={!!busy || !link.trim()}>{busy === "check" ? "Reading your site…" : "Check my site"}</button></div>
        </form>}
        <GoogleReturn result={back} google={google} />
        <SearchNumbers google={google} timezone={timezone} />
        {c && <Found check={c} quiet={google.numbers?.search?.quiet.length ?? 0} busy={busy} every={!changing && <EveryPick key={seo.every} agent="seo" every={seo.every} label="Checks your site" />} rewrite={() => run("rewrite", async () => { await api("POST", "/seo/rewrite"); router.refresh(); })} />}
        {c && <Rivals key={seo.watches} rivals={seo.rivals} most={seo.watches} timezone={timezone} />}
      </div>
    </>
  );
}

function Found({ check: c, quiet, busy, every, rewrite }: { every: React.ReactNode; check: SeoCheck; /** Pages Google shows and nobody opens. */ quiet: number; busy: string | null; rewrite: () => void }) {
  const fewer = c.before ? c.before.fix + c.before.improve - c.fix - c.improve : 0;
  const heads = quiet > 0 || c.issues.some((i) => HEADS.includes(i.id));
  return (
    <>
      <section className="section" aria-label="In short"><p className="lead"><b>{c.passed.length} of {c.passed.length + c.issues.length} checks right.</b> {c.issues.length ? <>{c.fix > 0 && <>{c.fix} to fix</>}{c.fix > 0 && c.improve > 0 && ", "}{c.improve > 0 && <>{c.improve} could be better</>}.</> : "Nothing to fix on these pages."} <span className="muted">{plural(c.pages.length, "page")} read{c.more > 0 && `, ${c.more} more not opened`}.{fewer !== 0 && ` ${Math.abs(fewer)} ${fewer > 0 ? "fewer" : "more"} than last time.`}</span></p>
      {c.issues.length > 0 && <p className="muted">Is your site&apos;s code on GitHub? <Link className="link" href="/agents/code">See what the Coding agent can fix</Link></p>}
        {every}</section>
      {c.issues.length > 2 && <section className="section"><h2>Start with these two</h2><div className="cards">{c.issues.slice(0, 2).map((i) => <Problem key={i.id} issue={i} />)}</div></section>}
      {(["fix", "improve"] as const).map((level) => { const list = c.issues.slice(c.issues.length > 2 ? 2 : 0).filter((i) => i.level === level); return list.length > 0 && (
        <section key={level} className="section"><h2>{level === "fix" ? (c.issues.length > 2 ? "Then fix these" : "Fix these") : "Could be better"}</h2><div className="cards">{list.map((i) => <Problem key={i.id} issue={i} />)}</div></section>); })}
      {(heads || c.rewrites) && <section className="section">
        <div className="between"><div><h2>Titles and descriptions</h2><p className="meta">Written from what each page says. Copy them to your site.</p></div>
          {heads && <button type="button" className="btn" disabled={!!busy} onClick={rewrite}>{busy === "rewrite" ? "Writing…" : c.rewrites ? "Write them again (1 AI draft)" : "Write them for me (1 AI draft)"}</button>}</div>
        {c.rewrites && <div className="cards">{c.rewrites.map((r) => (
          <article key={r.url} className="card"><Result url={r.url} title={r.title} description={r.description} />
            <div className="actions"><CopyButton text={r.title}>Copy title</CopyButton><CopyButton text={r.description}>Copy description</CopyButton></div></article>))}</div>}
      </section>}
      {c.passed.length > 0 && <section className="section"><h2>Already right</h2><ul className="right">{c.passed.map((p) => <li key={p}><Icon name="check" size={16} />{p}</li>)}</ul></section>}
    </>
  );
}

const SHOWN = 3;
export function Problem({ issue: i }: { issue: SeoIssue }) {
  const [all, setAll] = useState(false);
  return (
    <article className="card">
      <div><h3>{i.title}</h3><p className="muted">{i.why}</p></div>
      <ul className="where">{(all ? i.pages : i.pages.slice(0, SHOWN)).map((p) => <li key={p.url + p.found}><a className="mono clip" href={p.url} target="_blank" rel="noreferrer" title={p.url}>{path(p.url)}</a><span className="meta two">{p.found}</span></li>)}</ul>
      {i.pages.length > SHOWN && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${i.pages.length}`}</button>}
      <p className="how"><b>To fix it:</b> {i.how}</p>
      {i.code && <div className="snippet"><code className="terminal">{i.code}</code><CopyButton text={i.code} /></div>}
    </article>
  );
}

/** Other sites, and the pages they added since the check before. */
function Rivals({ rivals, most, timezone }: { rivals: RivalRow[]; /** How many the plan watches. */ most: number; timezone: string }) {
  const [editing, setEditing] = useState(false);
  const [links, setLinks] = useState(() => Array.from({ length: Math.min(most, Math.max(3, rivals.length)) }, (_, i) => rivals[i]?.link ?? ""));
  const { busy, run } = useAction();
  const router = useRouter();
  const save = () => run("rivals", async () => { await api("PUT", "/seo/rivals", { links: links.map((l) => l.trim()).filter(Boolean) }); setEditing(false); router.refresh(); });
  return (
    <section className="section">
      <div className="between"><div><h2>What competitors add</h2><p className="meta">Each check compares their list of pages with the last one.</p></div>{!editing && <button type="button" className="btn small" onClick={() => setEditing(true)}>{rivals.length ? "Change" : "Add competitors"}</button>}</div>
      {editing ? <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="field">{links.map((l, i) => <input key={i} aria-label={`Competitor ${i + 1}`} inputMode="url" autoCapitalize="off" spellCheck={false} maxLength={500} placeholder="theirsite.com" value={l} onChange={(e) => setLinks(links.map((x, n) => (n === i ? e.target.value : x)))} />)}{links.length < most && <div><button type="button" className="btn small" onClick={() => setLinks([...links, ""])}>Add another</button></div>}<span className="help">Up to {most}.</span></div>
        <div className="actions"><button className="btn primary" disabled={!!busy}>{busy ? "Reading their pages…" : "Save"}</button><button type="button" className="btn ghost" disabled={!!busy} onClick={() => setEditing(false)}>Cancel</button></div>
      </form> : rivals.length > 0 && <div className="cards">{rivals.slice(0, most).map((r) => (
        <article key={r.link} className="card"><div><h3>{short(r.link)}</h3><p className="meta">{r.problem ?? `${plural(r.pages, "page")}${r.checkedAt ? `, checked ${date(r.checkedAt, timezone)}` : ""}`}</p></div>
          {r.fresh.length > 0 ? <ul className="where">{r.fresh.slice(0, 6).map((f) => <li key={f.url}><a className="clip" href={f.url} target="_blank" rel="noreferrer nofollow" title={f.url}>{path(f.url)}</a><span className="meta">New on {date(f.seen, timezone)}</span></li>)}</ul> : !r.problem && <p className="muted">Nothing new yet.</p>}</article>))}</div>}
    </section>
  );
}

/** Roughly how a page looks in search results. */
export const Result = ({ url, title, description }: { url: string; title: string; description: string }) => (
  <div className="result"><span className="meta clip">{short(url)}</span><b>{title || "No title yet"}</b><p>{description || "No description yet"}</p></div>
);


/** How a score moved, in words. */
export const change = (now: number, before: number) => (now === before ? "Same as last time" : `${now > before ? "Up" : "Down"} ${Math.abs(now - before)}`);
const PIC: Record<string, string> = { OpenAI: "openai", Claude: "claude", Perplexity: "perplexity" };
const Mark = ({ name }: { name: string }) => PIC[name] ? <span className="glyph" aria-hidden><img src={`/agents/${PIC[name]}.svg`} width="16" height="16" alt="" /></span> : null;
const and = (list: string[]) => (list.length < 2 ? list[0] ?? "" : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);

export function GeoPage({ geo, google, timezone }: { geo: Geo; google: Google; timezone: string }) {
  const c = geo.check;
  const [link, setLink] = useState(geo.link);
  const [name, setName] = useState(geo.name);
  const [questions, setQuestions] = useState(() => (geo.questions.length ? geo.questions : ["", "", ""]));
  const [changing, setChanging] = useState(!c || !c.answers.length);
  const { busy, run } = useAction();
  const router = useRouter();
  const asked = questions.map((q) => q.trim()).filter(Boolean);
  const readers = c?.readers;
  const about = { ...(link.trim() ? { link } : {}), ...(name.trim() ? { name } : {}) };
  const suggest = () => run("suggest", async () => { const g = await api<Geo>("POST", "/geo/questions", about); setQuestions(g.questions); });
  const check = () => run("check", async () => { await api("POST", "/geo/check", { ...about, questions: asked }); setChanging(false); router.refresh(); });
  const groups = c ? [...new Set(c.answers.map((a) => a.question))].map((question) => ({ question, answers: c.answers.filter((a) => a.question === question) })) : [];
  return (
    <>
      <Head title={<span className="actions"><AgentTile id="geo" />GEO agent</span>} meta={c ? `Checked ${date(c.checkedAt, timezone)}` : "Whether AI assistants name you"}>
        {!changing && <><button type="button" className="btn ghost" disabled={!!busy} onClick={() => setChanging(true)}>Change questions</button><button type="button" className="btn primary" disabled={!!busy || !geo.assistant} onClick={check}>{busy === "check" ? "Asking… up to two minutes" : "Ask again"}</button></>}
      </Head>
      <div className="page mid">
        {changing && <form className="section ask-ai" onSubmit={(e) => { e.preventDefault(); check(); }}>
          <div className="pair">
            <div className="field"><label htmlFor="geo-name">The name to look for</label><input id="geo-name" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="field"><label htmlFor="geo-site">Your website</label><input id="geo-site" inputMode="url" autoCapitalize="off" spellCheck={false} maxLength={500} placeholder="yourcompany.com" value={link} onChange={(e) => setLink(e.target.value)} /></div>
          </div>
          <fieldset className="field"><legend className="label">What would a buyer ask before they know you?</legend>
            {questions.map((q, i) => <input key={i} aria-label={`Question ${i + 1}`} maxLength={200} value={q} placeholder={["best payroll software for a small bakery", "which tool …", "alternatives to …"][i] ?? "who can …"} onChange={(e) => setQuestions(questions.map((x, n) => (n === i ? e.target.value : x)))} />)}
            {questions.length < geo.tracked && <button type="button" className="link quiet add" onClick={() => setQuestions([...questions, ""])}><Icon name="plus" size={14} />Add a question</button>}
            <span className="help">Leave your own name out. {geo.assistant ? `It asks ${and(geo.asks.map((x) => `${x}'s AI`))}, with live web search, without saying who wants to know. It can follow ${plural(geo.tracked, "question")}.` : "This server has no AI key, so it can only check which AI crawlers your site lets in."}</span></fieldset>
          <div className="actions">
            <button className="btn primary" disabled={!!busy || (!asked.length && !link.trim()) || (!geo.assistant && !link.trim())}>{busy === "check" ? "Asking… up to two minutes" : geo.assistant && asked.length ? `Ask ${plural(asked.length, "question")}` : "Check my site"}</button>
            {geo.assistant && <button type="button" className="btn" disabled={!!busy} onClick={suggest}>{busy === "suggest" ? "Reading your site…" : "Suggest questions"}</button>}
            {groups.length > 0 && <button type="button" className="btn ghost" disabled={!!busy} onClick={() => setChanging(false)}>Cancel</button>}
          </div>
        </form>}
        {c && <div className="section">{groups.length > 0 && <Visibility c={c} history={geo.history} timezone={timezone} />}
          {geo.assistant && <EveryPick key={geo.every} agent="geo" every={geo.every} label="Asks them again" />}</div>}
        <Fixes fixes={geo.fixes} />
        {geo.share.length > 1 && c && <section className="section"><div><h2>Who the answers name</h2><p className="meta">Out of {plural(c.asked, "answer")}.</p></div>
          <ul className="share">{geo.share.map((x) => <li key={x.name} data-you={x.you || undefined}><span className="clip">{x.name}{x.you && " (you)"}</span><span className="bar" aria-hidden><span style={{ width: `${(x.answers / Math.max(1, c.asked)) * 100}%` }} /></span><span className="num meta">{x.answers}</span></li>)}</ul></section>}
        {c && groups.length > 0 && <section className="section"><h2>What they answered</h2>
          <div className="cards">{groups.map((g) => (
            <article key={g.question} className="card">
              <h3>{g.question}</h3>
              {g.answers.map((a) => <Answer key={a.assistant ?? c.assistant} a={a} by={a.assistant ?? c.assistant} />)}
              {!g.answers.some((a) => a.named) && g.answers.some((a) => !a.failed) && <Link className="btn small" href={`/agents/writer?for=${encodeURIComponent(g.question)}`}>Write an article that answers it</Link>}
            </article>))}</div></section>}
        {geo.places.length > 0 && <section className="section"><div><h2>Pages these answers were read from</h2><p className="meta">A mention there can reach the AI&apos;s next answer. You send the message yourself.</p></div>
          <div className="cards">{geo.places.map((p) => <Place key={p.url} place={p} />)}</div></section>}
        <FromAi google={google} />
        <Llms on={!!geo.link} />
        {readers && <section className="section">
          <div><h2>{readers.every((r) => r.allowed) ? "AI assistants may read your site" : "Your robots.txt keeps some AI assistants out"}</h2><p className="meta">{c.words !== null && (c.words < 50 ? `Your home page has only ${plural(c.words, "word")} before scripts run, so a crawler that doesn't run them sees almost nothing.` : `Your home page has ${c.words.toLocaleString("en-US")} words before any script runs, so crawlers can read it.`)}</p></div>
          <ul className="lines">{readers.map((r) => <li key={r.id}><div><span className="grow two"><b>{r.name}</b><span className="meta">{r.what}</span></span><span className={r.allowed ? "ok" : "err"}>{r.allowed ? "Allowed" : "Blocked"}</span></div></li>)}</ul>
        </section>}
      </div>
    </>
  );
}

/** One number for all of them, one for each, and how they moved. */
function Visibility({ c, history, timezone }: { c: NonNullable<Geo["check"]>; history: Geo["history"]; timezone: string }) {
  if (!c.asked) return <section className="section"><h2>No answers this time</h2><p className="muted">{c.answers[0]?.failed} It wasn&apos;t counted.</p></section>;
  const names = [...new Set(history.flatMap((h) => h.by.map((b) => b.name)))];
  return (
    <section className="section">
      <div className="verdict-now"><Score big value={c.score} levels={AI_LEVELS} label={`AI visibility ${c.score} out of 100`} />
        <div><h2>AI visibility</h2><p className="muted">Named in {c.named} of {plural(c.asked, "answer")}{c.linked ? `, and your site was a source for ${c.linked}` : ". Your site wasn't a source for any"}.</p>{c.before && <p className="meta">{change(c.score, c.before.score)} since {date(c.before.checkedAt, timezone)}</p>}</div></div>
      {c.by.length > 1 && <div className="areas">{c.by.map((b) => <div key={b.name} className="area"><span className="grow"><b className="who"><Mark name={b.name} />{b.name}</b><span className="meta">{b.named} of {plural(b.asked, "answer")}{b.before !== null && `. ${change(b.score, b.before)}`}</span></span><Score levels={AI_LEVELS} value={b.score} label={`${b.name}: ${b.score} out of 100`} /></div>)}</div>}
      <p className="meta">The score is the share of answers that name you. {and(c.by.map((b) => b.name))} {c.by.length > 1 ? "were" : "was"} asked with live web search, and the same question can get another answer tomorrow. People&apos;s own ChatGPT or Perplexity can answer differently, because it knows them.</p>
      {history.length > 1 && <details><summary className="link">Every check so far</summary><div className="table scores"><table><thead><tr><th>Checked</th><th>Score</th>{names.length > 1 && names.map((n) => <th key={n}>{n}</th>)}<th>Named</th></tr></thead>
        <tbody>{history.map((h) => <tr key={h.checkedAt}><td>{date(h.checkedAt, timezone)}</td><td className="num">{h.score}</td>{names.length > 1 && names.map((n) => <td key={n} className="num">{h.by.find((b) => b.name === n)?.score ?? "Not asked"}</td>)}<td className="num">{h.named} of {h.asked}</td></tr>)}</tbody></table></div></details>}
    </section>
  );
}

function Fixes({ fixes: f }: { fixes: Geo["fixes"] }) {
  const [all, setAll] = useState(false);
  if (!f.today.length && !f.more.length) return null;
  return (
    <section className="section">
      <div className="between"><div><h2>{f.today.length === 2 ? "Two changes for today" : f.today.length ? "One more for today" : "Today's changes are done"}</h2><p className="meta">Written from your own pages, for the questions you weren&apos;t named for. Paste them into your site, or <Link className="link" href="/agents/code">let the Coding agent do it</Link>.{f.done > 0 && ` ${f.done} done so far.`}</p></div>
        {f.more.length > 0 && <button type="button" className="btn small" onClick={() => setAll(!all)}>{all ? "Only today's" : `Show ${f.more.length} more`}</button>}</div>
      <div className="cards">{[...f.today, ...(all ? f.more : [])].map((x) => <Fix key={x.id} fix={x} />)}</div>
    </section>
  );
}
function Fix({ fix: f }: { fix: Geo["fixes"]["today"][number] }) {
  const { busy, run } = useAction();
  const router = useRouter();
  const mark = (state: "done" | "skipped") => run(state, async () => { await api("PATCH", `/geo/fixes/${f.id}`, { state }); router.refresh(); });
  return (
    <article className="card">
      <div><h3>{f.title}</h3><p className="muted">{f.why}</p></div>
      <p className="meta">On <a className="mono" href={f.page} target="_blank" rel="noreferrer">{path(f.page)}</a>{f.place && `, ${f.place[0].toLowerCase()}${f.place.slice(1)}`}</p>
      <p className="paste">{f.text}</p>
      <div className="actions"><CopyButton text={f.text} className="btn small">Copy text</CopyButton><button type="button" className="btn small" disabled={!!busy} onClick={() => mark("done")}>I&apos;ve added it</button><button type="button" className="btn small ghost" disabled={!!busy} onClick={() => mark("skipped")}>Skip</button></div>
    </article>
  );
}

function Answer({ a, by }: { a: NonNullable<Geo["check"]>["answers"][number]; by: string }) {
  return (
    <div className="answer">
      <div className="between top"><b className="who"><Mark name={by} />{by}</b>{!a.failed && <span className={`tag plain ${a.named ? "ok" : ""}`}>{a.named ? "Named" : "Not named"}</span>}</div>
      {a.failed ? <p className="err">{a.failed} It wasn&apos;t counted.</p> : <>
        {a.others.length > 0 && <div><p className="meta">{a.named ? "Also named" : "Named instead"}</p><div className="chips">{a.others.map((o) => <span key={o} className="tag plain">{o}</span>)}</div></div>}
        {a.said && <div><p className="meta">How it describes you{a.said.tone === "good" ? ", in good words" : a.said.tone === "bad" ? ", not kindly" : ""}</p><p>&ldquo;{a.said.quote}&rdquo;</p></div>}
        <details><summary className="link">Read the answer</summary><p className="prose">{a.answer}</p></details>
        {a.sources.length > 0 && <details><summary className="link">{plural(a.sources.length, "source")} it read</summary><ul className="where">{a.sources.map((s) => <li key={s.url}><a className="clip" href={s.url} target="_blank" rel="noreferrer nofollow" title={s.url}>{s.title || short(s.url)}</a><span className="meta clip">{short(s.url).split("/")[0]}</span></li>)}</ul></details>}
      </>}
    </div>
  );
}

function Place({ place: p }: { place: Geo["places"][number] }) {
  const [note, setNote] = useState<{ subject: string; body: string } | null>(null);
  const { busy, run } = useAction();
  return (
    <article className="card">
      <div><h3>{p.title || short(p.url)}</h3><p className="meta clip"><a href={p.url} target="_blank" rel="noreferrer nofollow" title={p.url}>{short(p.url)}</a></p></div>
      <p className="muted">Read for: {p.question}</p>
      <button type="button" className="btn small" disabled={!!busy} onClick={() => run("pitch", async () => setNote(await api("POST", "/geo/pitch", { url: p.url })))}>{busy ? "Reading the page…" : "Draft a message (1 AI draft)"}</button>
      {note && <Dialog title="Ask for a mention" onClose={() => setNote(null)}><div className="field"><span className="label">Subject</span><p>{note.subject}</p></div><p className="prose">{note.body}</p>
        <div className="foot"><CopyButton className="btn" text={note.subject}>Copy subject</CopyButton><CopyButton className="btn primary" text={note.body}>Copy message</CopyButton></div></Dialog>}
    </article>
  );
}

/** A file that tells AI assistants what is on the site. */
function Llms({ on }: { on: boolean }) {
  const [text, setText] = useState("");
  const { busy, run } = useAction();
  return on && (
    <section className="section">
      <div className="between"><div><h2>Your llms.txt</h2><p className="meta">A list of your pages for AI assistants, made from their own titles. Put it at yourcompany.com/llms.txt. Some assistants read it, and none promise to.</p></div>
        {text ? <CopyButton text={text} /> : <button type="button" className="btn small" disabled={!!busy} onClick={() => run("llms", async () => setText((await api<{ text: string }>("GET", "/geo/llms")).text))}>{busy ? "Reading your site…" : "Make it"}</button>}</div>
      {text && <code className="terminal tall">{text}</code>}
    </section>
  );
}
