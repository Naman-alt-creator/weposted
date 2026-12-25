"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, messageOf } from "./api";
import { useAutosave } from "./editor/autosave";
import { Confirm, Dialog, useAction, useToast } from "./feedback";
import { Head } from "./head";
import { Icon } from "./icons";
import { takeLink } from "./idea";
import type { Strategy } from "./types";

type Reply = { strategy: Strategy };
type Editable = Pick<Strategy, "about" | "audience" | "tone" | "message" | "topics" | "perWeek" | "ideas">;

/** One link in, one page to read, change and approve. */
export function StrategyPage({ strategy, website }: { strategy: Strategy | null; website: string }) {
  const [current, setCurrent] = useState(strategy);
  if (!current) return <><Head title="Strategy" /><div className="page mid"><LinkForm website={website} onDone={setCurrent} /></div></>;
  return <Plan key={String(current.createdAt)} strategy={current} onReplace={setCurrent} />;
}

function LinkForm({ website, onDone }: { website: string; onDone: (s: Strategy) => void }) {
  const [link, setLink] = useState(website);
  const { busy, run } = useAction();
  const make = (from: string) => run("make", async () => onDone((await api<Reply>("POST", "/strategy", { link: from })).strategy));
  // A page pasted on the landing page: they already asked for it to be read.
  useEffect(() => { const pasted = takeLink(); if (pasted) { setLink(pasted); make(pasted); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form className="section narrow" onSubmit={(e) => { e.preventDefault(); make(link); }}>
      <div className="field"><label htmlFor="link">Your website or public GitHub repository</label>
        <input id="link" autoFocus maxLength={500} value={link} placeholder="yoursite.com" onChange={(e) => setLink(e.target.value)} />
        <span className="help">WePosted reads up to five public pages there. It drafts who you&apos;re for, what to talk about and your first posts. You can change all of it before you approve.</span></div>
      <div><button className="btn primary" disabled={!!busy || link.trim().length < 3}>{busy ? "Reading and planning…" : "Draft my strategy"}</button></div>
      {busy && <p className="meta" role="status">This can take a minute. Keep this page open.</p>}
    </form>
  );
}

function Plan({ strategy, onReplace }: { strategy: Strategy; onReplace: (s: Strategy) => void }) {
  const [v, setV] = useState(strategy);
  const [again, setAgain] = useState(false);
  const [approving, setApproving] = useState(false);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const save = useAutosave<Editable>(async (patch) => {
    const { strategy: s } = await api<Reply>("PATCH", "/strategy", {
      ...patch,
      ...(patch.topics ? { topics: patch.topics.filter((t) => t.name.trim()) } : {}),
      ...(patch.ideas ? { ideas: patch.ideas.map((i) => ({ ...i, title: i.title.trim() || "Untitled idea" })) } : {}),
    });
    setV((x) => ({ ...x, approvedAt: s.approvedAt }));
  });
  const set = (patch: Partial<Editable>) => { setV((x) => ({ ...x, ...patch })); save.change(patch); };
  const area = (key: "about" | "audience" | "tone" | "message", label: string, placeholder: string, max: number) => (
    <div className="field"><label htmlFor={key}>{label}</label><textarea id={key} rows={3} maxLength={max} placeholder={placeholder} value={v[key]} onChange={(e) => set({ [key]: e.target.value })} /></div>
  );
  const rename = (n: number, name: string) => {
    const old = v.topics[n].name;
    set({ topics: v.topics.map((t, i) => (i === n ? { ...t, name } : t)), ...(old ? { ideas: v.ideas.map((i) => (i.topic === old ? { ...i, topic: name } : i)) } : {}) });
  };
  const write = (n: number) => run(`write${n}`, async () => {
    await save.flush();
    const { ideas } = (await api<Reply>("GET", "/strategy")).strategy;
    const idea = ideas[n];
    const { title, body } = await api<{ title: string; body: string }>("POST", "/ai/generate", { prompt: idea.prompt });
    const post = await api<{ id: string }>("POST", "/posts", { title, body, pillar: idea.topic });
    await api("PATCH", "/strategy", { ideas: ideas.map((i, k) => (k === n ? { ...i, postId: post.id } : i)) });
    router.push(`/compose/${post.id}`);
  });
  return (
    <>
      <Head title="Strategy" meta={v.approvedAt ? "Approved" : "Draft"}>
        {save.state === "failed" ? <button type="button" className="link err" onClick={() => save.flush().catch((e) => toast(messageOf(e), true))}>Not saved. Try again</button> : <span className="meta" role="status">{save.state === "saved" ? "Saved" : "Saving…"}</span>}
        <button type="button" className="btn" onClick={() => setAgain(true)}>Start from another link</button>
        {v.approvedAt ? <a className="btn primary" href="/week">Plan my week</a> : <button type="button" className="btn primary" onClick={() => setApproving(true)}>Approve</button>}
      </Head>
      <div className="page mid"><div className="stack">
        <section className="section">
          <p className="meta">Drafted from {v.pages.map((p, i) => <span key={p}>{i > 0 && ", "}<a href={p} target="_blank" rel="noreferrer">{p.replace(/^https?:\/\/(www\.)?|\/$/g, "")}</a></span>)}. Fix anything that&apos;s off.</p>
          <div className="split">
            {area("message", "What to be known for", "The one thing people should remember about you", 300)}
            {area("audience", "Who it's for", "Other shop owners in their first few years", 1000)}
            {area("about", "Who you are and what you do", "I run a two-person bakery and write about small business", 2000)}
            {area("tone", "How you sound", "Plain and warm. Short sentences. No hype.", 1000)}
          </div>
        </section>
        <section className="section">
          <div className="between"><div><h2>Topics</h2><p className="meta">What you&apos;ll keep coming back to</p></div>
            <button type="button" className="btn small" disabled={v.topics.length >= 8} onClick={() => setV({ ...v, topics: [...v.topics, { name: "", why: "" }] })}>Add topic</button></div>
          {!v.topics.length && <p className="muted">The pages didn&apos;t point to clear topics. Add two or three you know well.</p>}
          {v.topics.map((t, n) => (
            <div className="topic" key={n}>
              <input aria-label={`Topic ${n + 1}`} maxLength={60} placeholder="Building in public" value={t.name} onChange={(e) => rename(n, e.target.value)} />
              <textarea aria-label={`Why topic ${n + 1} fits`} rows={1} maxLength={400} placeholder="Why your readers care" value={t.why} onChange={(e) => set({ topics: v.topics.map((x, i) => (i === n ? { ...x, why: e.target.value } : x)) })} />
              <button type="button" className="btn ghost icon" aria-label={`Remove topic ${n + 1}`} onClick={() => set({ topics: v.topics.filter((_, i) => i !== n) })}><Icon name="close" size={16} /></button>
            </div>
          ))}
        </section>
        <section className="section">
          <div className="between"><div><h2>Post ideas</h2><p className="meta">Your week is planned from these, top first. After that, WePosted finds new ones on your pages.</p></div>
            <label className="actions meta">Posts a week<select value={v.perWeek} onChange={(e) => set({ perWeek: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></label></div>
          {!v.ideas.length && <div className="empty"><b>No ideas left</b><p>That&apos;s fine: WePosted looks for new ones on your pages when it plans your week.</p></div>}
          <div className="section">{v.ideas.map((idea, n) => (
            <article className="card" key={n}>
              <div className="between"><span className="actions"><span className="tag plain">{idea.topic || "No topic"}</span></span>
                <button type="button" className="btn ghost icon small" aria-label={`Remove idea ${n + 1}`} disabled={!!busy} onClick={() => set({ ideas: v.ideas.filter((_, i) => i !== n) })}><Icon name="close" size={16} /></button></div>
              <textarea aria-label={`Idea ${n + 1}`} rows={1} maxLength={300} value={idea.title} onChange={(e) => set({ ideas: v.ideas.map((x, i) => (i === n ? { ...x, title: e.target.value } : x)) })} />
              {idea.angle && <p className="muted">{idea.angle}</p>}
              {idea.lines.some((l) => l !== idea.title) && <blockquote className="meta">{idea.lines.map((l) => <p key={l}>{l}</p>)}</blockquote>}
              <div>{idea.postId ? <a className="btn small" href={`/compose/${idea.postId}`}>Open the draft</a> : <button type="button" className="btn small" disabled={!!busy} onClick={() => write(n)}>{busy === `write${n}` ? "Writing…" : "Write this post"}</button>}</div>
            </article>
          ))}</div>
        </section>
      </div></div>
      {again && <Dialog title="Start from another link" onClose={() => setAgain(false)}><p className="muted">This replaces the strategy on this page. Drafts you already wrote stay.</p><LinkForm website={v.link} onDone={onReplace} /></Dialog>}
      {approving && <Confirm title="Approve this strategy?" confirm="Approve" onClose={() => setApproving(false)}
        body={<p>Who you are, who it&apos;s for and how you sound replace what&apos;s in your brand voice, so new drafts follow them. The topics become content pillars. Nothing is published.</p>}
        action={async () => { await save.flush(); const { strategy: s } = await api<Reply>("POST", "/strategy/approve"); setV((x) => ({ ...x, approvedAt: s.approvedAt })); toast("Approved. Next, plan your week."); }} />}
    </>
  );
}
