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
import { Icon } from "./icons";
import { EveryPick } from "./every";
import { FromAi, GoogleReturn, SearchNumbers } from "./google";
import type { Geo, Google, GoogleResult, RivalRow, Seo, SeoCheck } from "./types";

const short = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
const path = (url: string) => { try { return new URL(url).pathname; } catch { return url; } };
const HEADS = ["title", "description", "same-title", "same-description", "long-title"];

export function SeoPage({ seo, google, back, timezone }: { seo: Seo; google: Google; back: GoogleResult; timezone: string }) {
  const [link, setLink] = useState(seo.link);
  const [changing, setChanging] = useState(!seo.check);
  const { busy, run } = useAction();
  const router = useRouter();
  const c = seo.check;
  const check = (at: string) => run("check", async () => { await api("POST", "/seo/check", { link: at }); setChanging(false); router.refresh(); });
  return (
    <>
      <Head title={<span className="actions"><span className="tile-mark"><Icon name="globe" size={16} /></span>SEO agent</span>} meta={c ? `${short(c.link)}, checked ${date(c.checkedAt, timezone)}` : undefined}>
        {c && !changing && <><button type="button" className="btn ghost" disabled={!!busy} onClick={() => setChanging(true)}>Change site</button><button type="button" className="btn primary" disabled={!!busy} onClick={() => check(c.link)}>{busy === "check" ? "Reading your site…" : "Check again"}</button></>}
      </Head>
      <div className="page mid">
        {changing && <form className="section narrow" onSubmit={(e) => { e.preventDefault(); check(link); }}>
          <div className="field"><label htmlFor="site">Your website</label><input id="site" inputMode="url" autoCapitalize="off" spellCheck={false} required maxLength={500} placeholder="yourcompany.com" value={link} onChange={(e) => setLink(e.target.value)} />
            <span className="help">It reads up to 50 pages and lists what keeps people from finding them in search. It changes nothing on your site and uses no AI drafts.</span></div>
          <div className="actions">{c && <button type="button" className="btn" onClick={() => setChanging(false)}>Cancel</button>}<button className="btn primary" disabled={!!busy || !link.trim()}>{busy === "check" ? "Reading your site…" : "Check my site"}</button></div>
        </form>}
        {c && !changing && <EveryPick key={seo.every} agent="seo" every={seo.every} label="Checks your site" />}
        <GoogleReturn result={back} google={google} />
        <SearchNumbers google={google} timezone={timezone} />
        {c && <Found check={c} quiet={google.numbers?.search?.quiet.length ?? 0} busy={busy} rewrite={() => run("rewrite", async () => { await api("POST", "/seo/rewrite"); router.refresh(); })} />}
        {c && <Rivals rivals={seo.rivals} timezone={timezone} />}
      </div>
    </>
  );
}

function Found({ check: c, quiet, busy, rewrite }: { check: SeoCheck; /** Pages Google shows and nobody opens. */ quiet: number; busy: string | null; rewrite: () => void }) {
  const fewer = c.before ? c.before.fix + c.before.improve - c.fix - c.improve : 0;
  const heads = quiet > 0 || c.issues.some((i) => HEADS.includes(i.id));
  return (
    <>
      <p className="lead"><b>{c.passed.length} of {c.passed.length + c.issues.length} checks right.</b> {c.issues.length ? <>{c.fix > 0 && <>{c.fix} to fix</>}{c.fix > 0 && c.improve > 0 && ", "}{c.improve > 0 && <>{c.improve} could be better</>}.</> : "Nothing to fix on these pages."} <span className="muted">{plural(c.pages.length, "page")} read{c.more > 0 && `, ${c.more} more not opened`}.{fewer !== 0 && ` ${Math.abs(fewer)} ${fewer > 0 ? "fewer" : "more"} than last time.`}</span></p>
      {c.issues.length > 2 && <section className="section"><h2>Start with these two</h2><div className="cards">{c.issues.slice(0, 2).map((i) => <Problem key={i.id} issue={i} />)}</div></section>}
      {(["fix", "improve"] as const).map((level) => { const list = c.issues.slice(c.issues.length > 2 ? 2 : 0).filter((i) => i.level === level); return list.length > 0 && (
        <section key={level} className="section"><h2>{level === "fix" ? (c.issues.length > 2 ? "Then fix these" : "Fix these") : "Could be better"}</h2><div className="cards">{list.map((i) => <Problem key={i.id} issue={i} />)}</div></section>); })}
      {(heads || c.rewrites) && <section className="section">
        <div className="between"><div><h2>Titles and descriptions</h2><p className="meta">Written from what each page says. You add them to your site.</p></div>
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
function Problem({ issue: i }: { issue: SeoIssue }) {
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
function Rivals({ rivals, timezone }: { rivals: RivalRow[]; timezone: string }) {
  const [editing, setEditing] = useState(false);
  const [links, setLinks] = useState(() => [0, 1, 2].map((i) => rivals[i]?.link ?? ""));
  const { busy, run } = useAction();
  const router = useRouter();
  const save = () => run("rivals", async () => { await api("PUT", "/seo/rivals", { links: links.map((l) => l.trim()).filter(Boolean) }); setEditing(false); router.refresh(); });
  return (
    <section className="section">
      <div className="between"><div><h2>What competitors add</h2><p className="meta">Each check compares their list of pages with the last one.</p></div>{!editing && <button type="button" className="btn small" onClick={() => setEditing(true)}>{rivals.length ? "Change" : "Add competitors"}</button>}</div>
      {editing ? <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="field">{links.map((l, i) => <input key={i} aria-label={`Competitor ${i + 1}`} inputMode="url" autoCapitalize="off" spellCheck={false} maxLength={500} placeholder="theirsite.com" value={l} onChange={(e) => setLinks(links.map((x, n) => (n === i ? e.target.value : x)))} />)}</div>
        <div className="actions"><button className="btn primary" disabled={!!busy}>{busy ? "Reading their pages…" : "Save"}</button><button type="button" className="btn ghost" disabled={!!busy} onClick={() => setEditing(false)}>Cancel</button></div>
      </form> : rivals.length > 0 && <div className="cards">{rivals.map((r) => (
        <article key={r.link} className="card"><div><h3>{short(r.link)}</h3><p className="meta">{r.problem ?? `${plural(r.pages, "page")}${r.checkedAt ? `, checked ${date(r.checkedAt, timezone)}` : ""}`}</p></div>
          {r.fresh.length > 0 ? <ul className="where">{r.fresh.slice(0, 6).map((f) => <li key={f.url}><a className="clip" href={f.url} target="_blank" rel="noreferrer nofollow" title={f.url}>{path(f.url)}</a><span className="meta">New on {date(f.seen, timezone)}</span></li>)}</ul> : !r.problem && <p className="muted">Nothing new yet.</p>}</article>))}</div>}
    </section>
  );
}

/** Roughly how a page looks in search results. */
export const Result = ({ url, title, description }: { url: string; title: string; description: string }) => (
  <div className="result"><span className="meta clip">{short(url)}</span><b>{title || "No title yet"}</b><p>{description || "No description yet"}</p></div>
);

export function GeoPage({ geo, google, timezone }: { geo: Geo; google: Google; timezone: string }) {
  const [link, setLink] = useState(geo.link);
  const [name, setName] = useState(geo.name);
  const [questions, setQuestions] = useState(() => (geo.questions.length ? geo.questions : ["", "", ""]));
  const { busy, run } = useAction();
  const router = useRouter();
  const c = geo.check;
  const asked = questions.map((q) => q.trim()).filter(Boolean);
  const readers = c?.readers;
  const about = { ...(link.trim() ? { link } : {}), ...(name.trim() ? { name } : {}) };
  const suggest = () => run("suggest", async () => { const g = await api<Geo>("POST", "/geo/questions", about); setQuestions(g.questions); });
  const check = () => run("check", async () => { await api("POST", "/geo/check", { ...about, questions: asked }); router.refresh(); });
  return (
    <>
      <Head title={<span className="actions"><span className="tile-mark"><Icon name="chat" size={16} /></span>GEO agent</span>} meta={c ? `Checked ${date(c.checkedAt, timezone)}` : "Whether AI assistants name you"} />
      <div className="page mid">
        <form className="section ask-ai" onSubmit={(e) => { e.preventDefault(); check(); }}>
          <div className="pair">
            <div className="field"><label htmlFor="geo-name">The name to look for</label><input id="geo-name" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="field"><label htmlFor="geo-site">Your website</label><input id="geo-site" inputMode="url" autoCapitalize="off" spellCheck={false} maxLength={500} placeholder="yourcompany.com" value={link} onChange={(e) => setLink(e.target.value)} /></div>
          </div>
          <fieldset className="field"><legend className="label">What would a buyer ask before they know you?</legend>
            {questions.map((q, i) => <input key={i} aria-label={`Question ${i + 1}`} maxLength={200} value={q} placeholder={["best payroll software for a small bakery", "which tool …", "alternatives to …"][i] ?? "who can …"} onChange={(e) => setQuestions(questions.map((x, n) => (n === i ? e.target.value : x)))} />)}
            <span className="help">Leave your own name out. {geo.assistant ? `It asks ${geo.assistant}'s AI, with live web search, without saying who wants to know. It can follow ${plural(geo.tracked, "question")}.` : "This server has no AI key, so it can only check which AI crawlers your site lets in."}</span></fieldset>
          <div className="actions">
            <button className="btn primary" disabled={!!busy || (!asked.length && !link.trim()) || (!geo.assistant && !link.trim())}>{busy === "check" ? "Asking… up to a minute" : geo.assistant && asked.length ? `Ask ${plural(asked.length, "question")}` : "Check my site"}</button>
            {geo.assistant && <button type="button" className="btn" disabled={!!busy} onClick={suggest}>{busy === "suggest" ? "Reading your site…" : "Suggest questions"}</button>}
            {questions.length < geo.tracked && <button type="button" className="btn ghost" onClick={() => setQuestions([...questions, ""])}><Icon name="plus" size={16} />Add a question</button>}
          </div>
        </form>
        {c && geo.assistant && <EveryPick key={geo.every} agent="geo" every={geo.every} label="Asks them again" />}
        <FromAi google={google} />
        {c && c.answers.length > 0 && <section className="section">
          <div><h2>{c.asked === 0 ? "No answers this time" : c.named ? `You were named in ${c.named} of ${plural(c.asked, "answer")}` : `You weren't named in ${c.asked === 1 ? "the answer" : `any of ${c.asked} answers`}`}</h2>
            {c.asked > 0 && <p className="meta">{c.linked ? `Your site was a source for ${c.linked}.` : "Your site wasn't a source for any."} From {c.assistant}&apos;s AI with live web search. The same question can get another answer tomorrow, and other assistants may answer differently.</p>}</div>
          <div className="cards">{c.answers.map((a) => (
            <article key={a.question} className="card">
              <div className="between top"><h3>{a.question}</h3>{!a.failed && <span className={`tag plain ${a.named ? "ok" : ""}`}>{a.named ? "Named" : "Not named"}</span>}</div>
              {a.failed ? <p className="err">{a.failed} It wasn&apos;t counted.</p> : <>
                {a.others.length > 0 && <div><p className="meta">{a.named ? "Also named" : "Named instead"}</p><div className="chips">{a.others.map((o) => <span key={o} className="tag plain">{o}</span>)}</div></div>}
                {a.said && <div><p className="meta">How it describes you{a.said.tone === "good" ? ", in good words" : a.said.tone === "bad" ? ", not kindly" : ""}</p><p>&ldquo;{a.said.quote}&rdquo;</p></div>}
                <details><summary className="link">Read the answer</summary><p className="prose">{a.answer}</p></details>
                {a.sources.length > 0 && <details><summary className="link">{plural(a.sources.length, "source")} it read</summary><ul className="where">{a.sources.map((s) => <li key={s.url}><a className="clip" href={s.url} target="_blank" rel="noreferrer nofollow" title={s.url}>{s.title || short(s.url)}</a><span className="meta clip">{short(s.url).split("/")[0]}</span></li>)}</ul></details>}
                {!a.named && <Link className="btn small" href={`/agents/writer?for=${encodeURIComponent(a.question)}`}>Write an article that answers it</Link>}
              </>}
            </article>))}</div>
          {geo.history.length > 1 && <p className="meta num">{geo.history.map((h) => `${date(h.checkedAt, timezone)}: ${h.named} of ${h.asked}`).join("  ·  ")}</p>}
        </section>}
        {geo.share.length > 1 && c && <section className="section"><div><h2>Who the answers name</h2><p className="meta">Out of {plural(c.asked, "answer")}.</p></div>
          <ul className="share">{geo.share.map((x) => <li key={x.name} data-you={x.you || undefined}><span className="clip">{x.name}{x.you && " (you)"}</span><span className="bar" aria-hidden><span style={{ width: `${(x.answers / Math.max(1, c.asked)) * 100}%` }} /></span><span className="num meta">{x.answers}</span></li>)}</ul></section>}
        {geo.places.length > 0 && <section className="section"><div><h2>Pages these answers were read from</h2><p className="meta">A mention there can reach the AI&apos;s next answer. You send the message yourself.</p></div>
          <div className="cards">{geo.places.map((p) => <Place key={p.url} place={p} />)}</div></section>}
        <Llms on={!!geo.link} />
        {readers && <section className="section">
          <div><h2>{readers.every((r) => r.allowed) ? "AI assistants may read your site" : "Your robots.txt keeps some AI assistants out"}</h2><p className="meta">{c.words !== null && (c.words < 50 ? `Your home page has only ${plural(c.words, "word")} before scripts run, so a crawler that doesn't run them sees almost nothing.` : `Your home page has ${c.words.toLocaleString("en-US")} words before any script runs, so crawlers can read it.`)}</p></div>
          <div className="files wide">{readers.map((r) => <div key={r.id} className="file"><Icon name={r.allowed ? "check" : "close"} size={16} /><span className="grow"><b>{r.name}</b><span className="meta">{r.what}</span></span><span className={r.allowed ? "meta" : "meta err"}>{r.allowed ? "Allowed" : "Blocked"}</span></div>)}</div>
          {readers.some((r) => !r.allowed) && <p className="meta">To let one in, add its name to robots.txt with &ldquo;Allow: /&rdquo;: {readers.filter((r) => !r.allowed).map((r) => r.id).join(", ")}.</p>}
        </section>}
      </div>
    </>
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
      <div className="between"><div><h2>Your llms.txt</h2><p className="meta">A list of your pages for AI assistants, made from their own titles. Put it at yoursite.com/llms.txt. Some assistants read it, and none promise to.</p></div>
        {text ? <CopyButton text={text} /> : <button type="button" className="btn small" disabled={!!busy} onClick={() => run("llms", async () => setText((await api<{ text: string }>("GET", "/geo/llms")).text))}>{busy ? "Reading your site…" : "Make it"}</button>}</div>
      {text && <code className="terminal tall">{text}</code>}
    </section>
  );
}
