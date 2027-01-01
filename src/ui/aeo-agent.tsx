"use client";
// The second half of the SEO agent: which of people's questions the brand's own pages answer. The code calls it aeo, for answer engine optimisation.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { OwnAnswer } from "@/db/schema";
import { api } from "./api";
import { EveryPick } from "./every";
import { CopyButton, useAction } from "./feedback";
import { date, plural } from "./format";
import { Head } from "./head";
import { AgentTile, Icon } from "./icons";
import { SeoParts } from "./search-agents";
import type { Aeo } from "./types";

const MAX = 10;
const path = (url: string) => { try { return new URL(url).pathname; } catch { return url; } };
const FIT = { direct: ["Answered", " ok"], buried: ["Hard to find", " warn"], missing: ["Not answered", ""] } as const;
const ORDER = { missing: 0, buried: 1, direct: 2 };

export function AeoPage({ aeo, timezone }: { aeo: Aeo; timezone: string }) {
  const [link, setLink] = useState(aeo.link);
  const [questions, setQuestions] = useState(() => (aeo.questions.length ? aeo.questions : ["", "", ""]));
  const { busy, run } = useAction();
  const router = useRouter();
  const c = aeo.check;
  const asked = questions.map((q) => q.trim()).filter(Boolean);
  const suggest = () => run("suggest", async () => { const a = await api<Aeo>("POST", "/aeo/questions", link.trim() ? { link } : {}); setQuestions(a.questions); });
  const [changing, setChanging] = useState(!c);
  const check = () => run("check", async () => { await api("POST", "/aeo/check", { ...(link.trim() ? { link } : {}), questions: asked }); setChanging(false); router.refresh(); });
  const ready = c?.answers.filter((a) => a.fit !== "direct" && a.answer && a.page && !a.notes.length).length ?? 0;
  return (
    <>
      <Head title={<span className="actions"><AgentTile id="seo" />SEO agent</span>} meta={c ? `Checked ${date(c.checkedAt, timezone)}` : "Whether your pages answer what people ask"}>
        {!changing && <><button type="button" className="btn ghost" disabled={!!busy} onClick={() => setChanging(true)}>Change questions</button><button type="button" className="btn primary" disabled={!!busy || !aeo.assistant} onClick={check}>{busy === "check" ? "Reading your pages… up to a minute" : "Check again"}</button></>}
      </Head>
      <div className="page mid">
        <SeoParts on="answers" />
        {changing && <form className="section ask-ai" onSubmit={(e) => { e.preventDefault(); check(); }}>
          <div className="field"><label htmlFor="aeo-site">Your website</label><input id="aeo-site" inputMode="url" autoCapitalize="off" spellCheck={false} required maxLength={500} placeholder="yourcompany.com" value={link} onChange={(e) => setLink(e.target.value)} /></div>
          <fieldset className="field"><legend className="label">What should your website answer?</legend>
            {questions.map((q, i) => <input key={i} aria-label={`Question ${i + 1}`} maxLength={200} value={q} placeholder={["how much does it cost", "how long does it take to set up", "does it work with …"][i] ?? "how is it different from …"} onChange={(e) => setQuestions(questions.map((x, n) => (n === i ? e.target.value : x)))} />)}
            {questions.length < MAX && <button type="button" className="link quiet add" onClick={() => setQuestions([...questions, ""])}><Icon name="plus" size={14} />Add a question</button>}
            <span className="help">{aeo.assistant ? "It reads up to 10 of your pages. It changes nothing on them." : "This needs an AI key on the server."}</span></fieldset>
          <div className="actions">
            <button className="btn primary" disabled={!!busy || !aeo.assistant || !asked.length || !link.trim()}>{busy === "check" ? "Reading your pages… up to a minute" : asked.length ? `Check ${plural(asked.length, "question")}` : "Check my pages"}</button>
            {aeo.assistant && <button type="button" className="btn" disabled={!!busy || !link.trim()} onClick={suggest}>{busy === "suggest" ? "Reading your site…" : "Suggest questions"}</button>}
            {c && <button type="button" className="btn ghost" disabled={!!busy} onClick={() => setChanging(false)}>Cancel</button>}
          </div>
        </form>}
        {c && <section className="section">
          <div className="between"><div><h2>Your pages answer {c.direct} of {plural(c.asked, "question")} directly</h2><p className="meta">From {plural(c.read, "page")}. Search engines and assistants choose for themselves what to quote. No code or file makes them, but a clear answer on the page gives them something to use.</p></div>
            {ready > 0 && <Link className="btn" href="/agents/code">Put {ready === 1 ? "this answer" : `${ready} answers`} on the site</Link>}</div>
          <div className="cards">{[...c.answers].sort((a, b) => ORDER[a.fit] - ORDER[b.fit]).map((a) => <Answer key={a.question} a={a} />)}</div>
          {aeo.history.length > 1 && <p className="meta num">{aeo.history.map((h) => `${date(h.checkedAt, timezone)}: ${h.direct} of ${h.asked}`).join("  ·  ")}</p>}
          <EveryPick key={aeo.every} agent="aeo" every={aeo.every} label="Looks again" />
        </section>}
      </div>
    </>
  );
}

function Answer({ a }: { a: OwnAnswer }) {
  const [name, tone] = FIT[a.fit];
  return (
    <article className="card">
      <div className="between top"><h3>{a.question}</h3><span className={`tag plain${tone}`}>{name}</span></div>
      {a.quote && <div><p className="meta">On <a className="link" href={a.page} target="_blank" rel="noreferrer" title={a.page}>{path(a.page)}</a></p><p>&ldquo;{a.quote}&rdquo;</p></div>}
      {a.fit !== "direct" && a.answer && <div className="snippet"><p className="meta">{a.page ? <>For <a className="link" href={a.page} target="_blank" rel="noreferrer" title={a.page}>{path(a.page)}</a></> : "For your site"}</p><div><b>{a.heading}</b><p>{a.answer}</p></div>
        {a.notes.map((n) => <p key={n.message} className="warn">{n.message}</p>)}<CopyButton text={`${a.heading}\n\n${a.answer}`}>Copy answer</CopyButton></div>}
      {a.fit !== "direct" && a.need && <p className="muted">Only you can add: {a.need}</p>}
      {a.fit === "missing" && !a.answer && <Link className="btn small" href={`/agents/writer?for=${encodeURIComponent(a.question)}`}>Write an article that answers it</Link>}
    </article>
  );
}
