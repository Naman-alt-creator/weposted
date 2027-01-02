"use client";
// The pages of the Writer agent: what to write next, and one article.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { checkArticle, sections } from "@/core/article";
import type { ArticleTopic } from "@/db/schema";
import { AiRuleNote } from "./ai-rule";
import { api, messageOf } from "./api";
import { Blocks, parse } from "./blog/markdown";
import { SAVE_TEXT, useAutosave } from "./editor/autosave";
import { MakePicture } from "./editor/picture";
import { ConfirmButton, CopyButton, useAction, useToast } from "./feedback";
import { date, plural, when } from "./format";
import { EveryPick } from "./every";
import { Head } from "./head";
import { AgentTile, Glyph, Icon } from "./icons";
import { Result } from "./search-agents";
import type { ArticleFull, ArticlePlace, ArticleRow, Every, Media } from "./types";

const TONES = [["", "Your own voice"], ["authoritative", "Authoritative"], ["conversational", "Conversational"], ["direct", "Direct"]] as const;
const Mark = () => <AgentTile id="writer" />;

export function WriterPage({ articles, topics: first, start, old: page, every, timezone, on, draws }: { articles: ArticleRow[]; topics: ArticleTopic[]; start: string; /** A page of theirs to start from. */ old: string | null; every: Every; timezone: string; /** An AI is set up on this server. */ on: boolean; /** It can make pictures. */ draws: boolean }) {
  const [phrase, setPhrase] = useState(start);
  const [notes, setNotes] = useState("");
  const [topics, setTopics] = useState(first);
  const [old, setOld] = useState(page); // the page to bring up to date
  const [tone, setTone] = useState("");
  const [picture, setPicture] = useState(true);
  const { busy, run } = useAction();
  const router = useRouter();
  const write = (about: string) => run(`write:${about}`, async () => { const { id } = await api<{ id: string }>("POST", old === null ? "/articles" : "/articles/refresh", { phrase: about, notes, ...(old === null ? { picture } : { url: old }), ...(tone ? { tone } : {}) }); router.push(`/agents/writer/${id}`); });
  const writing = busy?.startsWith("write:");
  return (
    <>
      <Head title={<span className="actions"><Mark />Writer agent</span>} meta="Articles for your own site" />
      <div className="page mid">
        <form className="section narrow" onSubmit={(e) => { e.preventDefault(); write(phrase.trim()); }}>
          <div className="seg" role="group" aria-label="What to write"><button type="button" aria-pressed={old === null} onClick={() => setOld(null)}>A new article</button><button type="button" aria-pressed={old !== null} onClick={() => setOld(old ?? "")}>Update a page</button></div>
          {old !== null && <div className="field"><label htmlFor="old">The page on your site</label><input id="old" required inputMode="url" autoCapitalize="off" spellCheck={false} maxLength={500} placeholder="yourcompany.com/blog/payroll" value={old} onChange={(e) => setOld(e.target.value)} /><span className="help">It keeps what still helps and fixes the rest. Your page only changes when you put the new text there.</span></div>}
          <div className="field"><label htmlFor="phrase">Which search should it answer?{old !== null && <> <span className="meta">Optional</span></>}</label><input id="phrase" required={old === null} minLength={3} maxLength={200} placeholder="how to run payroll for a small bakery" value={phrase} onChange={(e) => setPhrase(e.target.value)} />{old !== null && <span className="help">Left empty, it takes the search people already find that page with. That needs Google Search Console, connected on the SEO agent&apos;s page.</span>}</div>
          <div className="field"><label htmlFor="notes">{old === null ? "What do you know about it?" : "What has changed since?"} <span className="meta">Optional</span></label><textarea id="notes" rows={4} maxLength={20_000} placeholder="Facts, examples, prices, links" value={notes} onChange={(e) => setNotes(e.target.value)} /><span className="help">It writes from your website and these notes, and points out what they don't back up. The more you add, the better it gets.</span></div>
          <div className="field"><label htmlFor="tone">Tone</label><select id="tone" value={tone} onChange={(e) => setTone(e.target.value)}>{TONES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></div>
          {old === null && draws && <label className="check"><input type="checkbox" checked={picture} onChange={(e) => setPicture(e.target.checked)} /><span>Make a picture for the top too</span></label>}
          <div className="actions"><button className="btn primary" disabled={!!busy || !on || (old === null ? phrase.trim().length < 3 : !old.trim())}>{writing ? "Writing… up to three minutes" : old === null ? "Write the article" : "Write the new version"}</button></div>
          {!on && <p className="meta">Writing isn&apos;t switched on yet. It starts when an OpenAI or Claude API key is added on the server.</p>}
        </form>
        <section className="section">
          <div className="between"><h2>What to write next</h2>{on && <button type="button" className="btn small" disabled={!!busy} onClick={() => run("topics", async () => { const t = await api<{ topics: ArticleTopic[] }>("POST", "/articles/topics"); setTopics(t.topics); })}>{busy === "topics" ? "Reading your site…" : topics.length ? "Suggest others" : "Suggest topics"}</button>}</div>
          {topics.length ? <div className="cards">{topics.map((t) => (
            <article key={t.phrase} className="card"><div><h3>{t.title}</h3><p className="meta">Search: {t.phrase}</p></div><p className="muted">{t.why}</p>
              <div><button type="button" className="btn small" disabled={!!busy} onClick={() => { setPhrase(t.phrase); document.getElementById("notes")?.focus(); }}>Use this</button></div></article>))}</div>
            : <p className="muted">Suggestions come from your website, from questions where the GEO agent found an AI that didn&apos;t name you, and from Google Search Console once you connect it.</p>}
          {topics.length > 0 && <p className="meta">WePosted can&apos;t tell you how many people look for these.</p>}
        </section>
        <section className="section">
          <div className="between"><h2>Articles</h2>{on && <EveryPick key={every} agent="writer" every={every} label="Writes one by itself" />}</div>
          {articles.length ? <div className="cards">{articles.map((a) => (
            <Link key={a.id} className="card press" href={`/agents/writer/${a.id}`}><div><h3>{a.title || "Untitled"}</h3><p className="meta">{a.phrase}</p></div><p className="meta">{plural(a.words, "word")}, {date(a.updatedAt, timezone)}{a.url ? ", published" : ""}{a.postId ? ", shared" : ""}</p></Link>))}</div>
            : <p className="muted">None yet.</p>}
        </section>
      </div>
    </>
  );
}

type Change = Partial<Pick<ArticleFull, "title" | "slug" | "description" | "body" | "url" | "phrase">>;

export function ArticlePage({ article: a, site, timezone }: { article: ArticleFull; site: string; timezone: string }) {
  const [v, setV] = useState({ title: a.title, slug: a.slug, description: a.description, body: a.body, url: a.url, phrase: a.phrase });
  const [reading, setReading] = useState(true);
  const [picture, setPicture] = useState(a.picture);
  const save = useAutosave<Change>(async (patch) => { await api("PATCH", `/articles/${a.id}`, patch); });
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const set = (patch: Change) => { setV({ ...v, ...patch }); save.change(patch); };
  const checks = checkArticle(v);
  const claims = a.notes.filter((n) => n.code !== "new_link");
  const host = site.replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || "yourcompany.com";
  const html = () => run("html", async () => { await save.flush(); const { html } = await api<ArticleFull>("GET", `/articles/${a.id}`); await navigator.clipboard.writeText(html).then(() => toast("Copied."), () => toast("Your browser didn't allow copying.", true)); });
  const share = () => run("share", async () => { await save.flush(); const { postId } = await api<{ postId: string }>("POST", `/articles/${a.id}/share`); router.push(`/compose/${postId}`); });
  return (
    <>
      <Head title={<span className="actions"><Link className="btn ghost icon small" href="/agents/writer" aria-label="All articles"><Icon name="left" size={16} /></Link>Article</span>} meta={save.state === "failed" ? undefined : SAVE_TEXT[save.state]}>
        {save.state === "failed" && <button type="button" className="link err" onClick={() => save.flush().catch((e) => toast(messageOf(e), true))}>Not saved. Try again</button>}
        <ConfirmButton className="btn ghost" title="Delete this article?" body={a.postId ? "The post made from it stays." : "This can't be undone."} confirm="Delete" action={async () => { await api("DELETE", `/articles/${a.id}`); router.push("/agents/writer"); router.refresh(); }}>Delete</ConfirmButton>
        <button type="button" className="btn primary" disabled={!!busy} onClick={share}>{busy === "share" ? "Opening…" : a.postId ? "Open the post about it" : "Share it on your channels"}</button>
      </Head>
      <div className="page wide article-page">
        <div className="section">
          <div className="field"><label htmlFor="a-title">Title</label><input id="a-title" maxLength={200} value={v.title} onChange={(e) => set({ title: e.target.value })} /></div>
          <div className="field"><label htmlFor="a-desc">Description for search results</label><textarea id="a-desc" rows={2} maxLength={500} value={v.description} onChange={(e) => set({ description: e.target.value })} /></div>
          <div className="between"><div className="seg" role="group" aria-label="Show"><button type="button" aria-pressed={reading} onClick={() => setReading(true)}>Read</button><button type="button" aria-pressed={!reading} onClick={() => setReading(false)}>Edit</button></div>
            <div className="actions"><CopyButton text={v.body}>Copy Markdown</CopyButton><button type="button" className="btn small" disabled={!!busy} onClick={html}>Copy HTML</button></div></div>
          {reading ? <article className="card article">{picture && <img src={picture.url} alt={picture.alt} />}<h2 className="big">{v.title}</h2><Blocks blocks={parse(v.body)} /></article> : <textarea className="article-text" aria-label="The article, in Markdown" maxLength={100_000} value={v.body} onChange={(e) => set({ body: e.target.value })} />}
          {v.body.trim() && <Parts id={a.id} body={v.body} before={save.flush} onBody={(body, undo) => { setV((now) => ({ ...now, body })); if (undo) save.change({ body }); }} />}
        </div>
        <aside className="stack">
          <section className="section"><h2>In search results</h2><div className="card"><Result url={`${host}/${v.slug}`} title={v.title} description={v.description} /></div></section>
          <Publish a={a} url={v.url} claims={claims.length} timezone={timezone} before={save.flush} />
          <Picture id={a.id} picture={picture} title={v.title} onPicture={setPicture} />
          {claims.length > 0 && <section className="section"><h2>Check before you publish</h2><ul className="right warn-list">{claims.map((n) => <li key={n.message}><i className="dot" aria-hidden />{n.message}</li>)}</ul></section>}
          {a.gaps.length > 0 && <section className="section"><h2>Only you can add</h2><ul className="right">{a.gaps.map((g) => <li key={g}><Icon name="plus" size={16} />{g}</li>)}</ul></section>}
          <section className="section"><h2>Easy to find</h2><ul className="right">{checks.map((c) => <li key={c.id} className={c.ok ? "" : "todo"}><Icon name={c.ok ? "check" : "minus"} size={16} />{c.text}</li>)}</ul></section>
          <section className="section">
            <div className="field"><label htmlFor="a-phrase">The search it answers</label><input id="a-phrase" minLength={3} maxLength={200} value={v.phrase} onChange={(e) => { setV({ ...v, phrase: e.target.value }); if (e.target.value.trim().length >= 3) save.change({ phrase: e.target.value }); }} /></div>
            <div className="field"><label htmlFor="a-slug">Page address</label><input id="a-slug" maxLength={100} spellCheck={false} value={v.slug} onChange={(e) => set({ slug: e.target.value })} /></div>
            <div className="field"><label htmlFor="a-url">Where you published it</label><input id="a-url" type="url" maxLength={500} placeholder="https://" value={v.url} onChange={(e) => { setV({ ...v, url: e.target.value }); if (!e.target.value || (e.target.validity.valid && /^https?:\/\/\S+\.\S/.test(e.target.value))) save.change({ url: e.target.value }); }} /><span className="help">{v.url ? "Posts about it will link here." : "Add its address so posts can link to it."}</span></div>
          </section>
          {a.sources.length > 0 && <section className="section"><h2>Written from</h2><ul className="where">{a.sources.map((s) => <li key={s}><a className="clip" href={s} target="_blank" rel="noreferrer">{s.replace(/^https?:\/\/(www\.)?/i, "")}</a></li>)}</ul></section>}
        </aside>
      </div>
    </>
  );
}

const STATE: Record<string, string> = { scheduled: "Goes out", publishing: "Going out now", published: "Published", needs_action: "Waiting for you", failed: "It didn't go out" };
/** Put it on a connected blog, now or later, or propose it to the repository their site is made from. */
function Publish({ a, url, claims, timezone, before }: { a: ArticleFull; url: string; claims: number; timezone: string; before: () => Promise<unknown> }) {
  const open = a.blogs.filter((b) => !b.status || b.status === "draft" || b.status === "failed"), out = a.blogs.filter((b) => b.status && b.status !== "draft");
  const [picked, setPicked] = useState(open[0]?.accountId ?? "");
  const [later, setLater] = useState(false);
  const [at, setAt] = useState("");
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const going = out.some((b) => b.status === "publishing");
  useEffect(() => { if (!going) return; const t = setInterval(() => router.refresh(), 4000); return () => clearInterval(t); }, [going, router]);
  const to: ArticlePlace | undefined = open.find((b) => b.accountId === picked) ?? open[0];
  const ready = async () => { await before(); return api<{ postId: string; versionId: string }>("POST", `/articles/${a.id}/publish`, { accountId: to!.accountId }); };
  const go = async () => {
    const { postId, versionId } = await ready();
    const { failed } = await api<{ failed: { reason: string }[] }>("POST", `/posts/${postId}/schedule`, { versionIds: [versionId], mode: later ? "at" : "now", ...(later ? { at } : {}) });
    if (failed.length) throw new Error(failed[0].reason);
    toast(later ? "It goes out at that time." : "It's on its way."); router.refresh();
  };
  const look = () => run("look", async () => { const { postId, versionId } = await ready(); router.push(`/compose/${postId}?version=${versionId}`); });
  const check = claims ? ` There ${claims === 1 ? "is one thing" : `are ${claims} things`} to check first, further down this page.` : "";
  const online = !!url && !out.some((b) => b.status === "published"); // an update of a page, or put there by hand
  return (
    <section className="section"><h2>Publish it</h2>
      {out.length > 0 && <ul className="where">{out.map((b) => <li key={b.accountId}><span className="actions"><Glyph id={b.platform} name={b.name} size="s" /><span>{STATE[b.status!] ?? b.status}{b.at && b.status !== "failed" ? `, ${when(b.at, timezone)}` : ""}</span>{b.url ? <a className="link" href={b.url} target="_blank" rel="noreferrer">Open it</a> : b.status !== "publishing" && a.postId && <Link className="link" href={`/compose/${a.postId}`}>{b.status === "scheduled" ? "Change" : "Look at it"}</Link>}</span>{b.error && <span className="meta">{b.error}</span>}</li>)}</ul>}
      {online ? <p className="muted">This page is already online. Put the new text there{a.repo ? ", or propose it on GitHub" : ""}: publishing it to a blog would make a second page.</p> : to && <>
        {open.length > 1 && <select aria-label="Where" value={to.accountId} onChange={(e) => setPicked(e.target.value)}>{open.map((b) => <option key={b.accountId} value={b.accountId}>{b.name}, {b.handle}</option>)}</select>}
        {open.length === 1 && <p className="actions"><Glyph id={to.platform} name={to.name} size="s" />{to.name}<span className="meta clip">{to.handle}</span></p>}
        {to.aiRule ? <>
          <AiRuleNote rule={to.aiRule}>This article was written for your own site, so take out links and lines that sell before you approve it. WePosted adds a line that says AI helped.</AiRuleNote>
          <div className="actions"><button type="button" className="btn primary small" disabled={!!busy} onClick={look}>{busy === "look" ? "Opening…" : `Review it for ${to.name}`}</button></div>
        </> : <>
        <div className="seg" role="group" aria-label="When"><button type="button" aria-pressed={!later} onClick={() => setLater(false)}>Now</button><button type="button" aria-pressed={later} onClick={() => setLater(true)}>Pick a time</button></div>
        {later && <div className="field"><input type="datetime-local" aria-label={`Date and time in ${timezone.replaceAll("_", " ")}`} value={at} onChange={(e) => setAt(e.target.value)} /><span className="help">Time in {timezone.replaceAll("_", " ")}.</span></div>}
        <div className="actions"><ConfirmButton className="btn primary small" disabled={!!busy || (later && !at)} title={later ? `Publish to ${to.name} at that time?` : `Publish to ${to.name} now?`} body={`It goes to ${to.handle}, where everyone can read it.${check}`} confirm={later ? "Set the time" : "Publish"} action={go}>{later ? "Set the time" : "Publish"}</ConfirmButton>
          <button type="button" className="btn ghost small" disabled={!!busy} onClick={look}>{busy === "look" ? "Opening…" : "See it there first"}</button></div>
        </>}
      </>}
      {a.repo && (!url || online) && <div className="actions"><ConfirmButton disabled={!!busy} title="Open a pull request?" body={`It adds the text to ${a.repo.name}, written like your other Markdown articles. Your site changes when you merge it.${a.repo.public ? " That repository is public, so everyone can see the pull request." : ""}${check}`} confirm="Open pull request" action={async () => { await before(); await api("POST", `/articles/${a.id}/pull`); toast("The pull request is open."); router.refresh(); }}>Propose it on GitHub</ConfirmButton>{a.pull && <a className="link" href={a.pull} target="_blank" rel="noreferrer">See the pull request</a>}</div>}
      {!a.blogs.length && !a.repo && !online && <p className="muted">Copy it to your own site, or <Link className="link" href="/channels">connect a blog</Link> such as WordPress, Webflow or Ghost. If your articles are Markdown files on GitHub, <Link className="link" href="/agents/code">connect the repository</Link>.</p>}
    </section>
  );
}

const HOW = [["Make it shorter", "Shorter"], ["Say more, from what is already there", "Longer"], ["Make it plainer and easier to read", "Plainer"], ["Make it more direct", "More direct"], ["Make it more conversational", "More conversational"], ["Make it more authoritative", "More authoritative"]] as const;
/** Change one part and leave the rest as it is. */
function Parts({ id, body, before, onBody }: { id: string; body: string; before: () => Promise<unknown>; onBody: (body: string, undo?: boolean) => void }) {
  const parts = sections(body);
  const [part, setPart] = useState(0);
  const [how, setHow] = useState<string>(HOW[0][0]);
  const [last, setLast] = useState<string | null>(null);
  const { busy, run } = useAction();
  const go = () => run("part", async () => { await before(); const a = await api<ArticleFull>("POST", `/articles/${id}/rewrite`, { part: Math.min(part, parts.length - 1), how }); setLast(body); onBody(a.body); });
  return (
    <div className="card parts"><h2>Change one part</h2>
      <div className="pair"><select aria-label="Which part" value={Math.min(part, parts.length - 1)} onChange={(e) => setPart(Number(e.target.value))}>{parts.map((p, i) => <option key={i} value={i}>{p.heading || "The opening"}</option>)}</select>
        <select aria-label="How" value={how} onChange={(e) => setHow(e.target.value)}>{HOW.map(([say, name]) => <option key={say} value={say}>{name}</option>)}</select></div>
      <div className="actions"><button type="button" className="btn small" disabled={!!busy} onClick={go}>{busy ? "Writing…" : "Rewrite it"}</button>{last !== null && <button type="button" className="btn ghost small" disabled={!!busy} onClick={() => { onBody(last, true); setLast(null); }}>Undo</button>}</div>
    </div>
  );
}

function Picture({ id, picture, title, onPicture }: { id: string; picture: Media | null; title: string; onPicture: (m: Media) => void }) {
  const [making, setMaking] = useState(false);
  return (
    <section className="section"><h2>Picture</h2>
      <div className="actions"><button type="button" className="btn small" onClick={() => setMaking(true)}>{picture ? "Make another" : "Make a picture"}</button>{picture && <a className="btn ghost small" href={picture.url} download>Download</a>}</div>
      {making && <MakePicture text={title} shape="wide" fixed use="Done" onClose={() => setMaking(false)} onUse={() => setMaking(false)}
        make={async (i) => { const m = await api<Media>("POST", `/articles/${id}/picture`, { about: i.about, change: i.change, look: i.look }); onPicture(m); return m; }} />}
    </section>
  );
}
