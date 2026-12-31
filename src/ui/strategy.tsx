"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, messageOf } from "./api";
import { useAutosave } from "./editor/autosave";
import { Confirm, Dialog, useAction, useToast } from "./feedback";
import { Head } from "./head";
import { Icon } from "./icons";
import { hasLink } from "./idea";
import { DraftedFrom, SourceForm } from "./source-form";
import type { Strategy } from "./types";

type Reply = { strategy: Strategy };
type Editable = Pick<Strategy, "about" | "audience" | "tone" | "message" | "topics" | "perWeek" | "ideas" | "model" | "features" | "voice" | "marketing" | "rivals">;

/** A website in, one page to read, change and approve. */
export function StrategyPage({ strategy, website }: { strategy: Strategy | null; website: string }) {
  if (!strategy) return <><Head title="Strategy" /><div className="page mid"><div className="narrow section"><p className="muted">Give WePosted your website. It works out what you sell, who it&apos;s for and what to do first, and your agents start from that. You can change all of it.</p><SourceForm initial={website} /></div></div></>;
  return <Plan key={String(strategy.createdAt)} strategy={strategy} />;
}

/** A list written one item per line. */
function Lines({ id, label, help, value, max, onChange }: { id: string; label: string; help: string; value: string[]; max: number; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join("\n"));
  return <div className="field"><label htmlFor={id}>{label}</label><textarea id={id} rows={4} aria-describedby={`${id}-help`} value={text} onChange={(e) => { setText(e.target.value); onChange(e.target.value.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, max)); }} /><span className="help" id={`${id}-help`}>{help}</span></div>;
}

function Plan({ strategy }: { strategy: Strategy }) {
  const [v, setV] = useState(strategy);
  const [again, setAgain] = useState(false);
  useEffect(() => { if (hasLink()) setAgain(true); }, []); // pasted on the front page
  const [approving, setApproving] = useState(false);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const save = useAutosave<Editable>(async (patch) => {
    const { strategy: s } = await api<Reply>("PATCH", "/strategy", {
      ...patch,
      ...(patch.topics ? { topics: patch.topics.filter((t) => t.name.trim()) } : {}),
      ...(patch.rivals ? { rivals: patch.rivals.filter((r) => r.name.trim()) } : {}),
      ...(patch.ideas ? { ideas: patch.ideas.map((i) => ({ ...i, title: i.title.trim() || "Untitled idea" })) } : {}),
    });
    setV((x) => ({ ...x, approvedAt: s.approvedAt }));
  });
  const set = (patch: Partial<Editable>) => { setV((x) => ({ ...x, ...patch })); save.change(patch); };
  const area = (key: "about" | "audience" | "tone" | "message" | "model", label: string, placeholder: string, max: number) => (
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
        <button type="button" className="btn" onClick={() => setAgain(true)}>Start from another website</button>
        {v.approvedAt ? <a className="btn primary" href="/home">Open the Agents Feed</a> : <button type="button" className="btn primary" onClick={() => setApproving(true)}>Approve</button>}
      </Head>
      <div className="page mid"><div className="stack">
        <section className="section">
          <DraftedFrom strategy={v} />
          <div className="split">
            {area("message", "What to be known for", "The one thing people should remember about you", 300)}
            {area("audience", "Who it's for", "Other shop owners in their first few years", 1000)}
            {area("about", "Who you are and what you do", "I run a two-person bakery and write about small business", 2000)}
            {area("tone", "How you sound", "Plain and warm. Short sentences. No hype.", 1000)}
            {area("model", "How it makes money", "A monthly subscription, with a free trial", 1000)}
            <Lines id="features" label="What it does" help="One per line" max={20} value={v.features} onChange={(features) => set({ features })} />
            <Lines id="voice" label="Rules for sounding like you" help="One per line. Every draft follows them." max={20} value={v.voice} onChange={(voice) => set({ voice })} />
            <Lines id="marketing" label="What to do first" help="One per line, most important first" max={10} value={v.marketing} onChange={(marketing) => set({ marketing })} />
          </div>
        </section>
        <section className="section">
          <div className="between"><div><h2>Competitors</h2><p className="meta">Who buyers compare you with. The agents use this to say how you differ, never to talk them down.</p></div>
            <button type="button" className="btn small" disabled={v.rivals.length >= 10} onClick={() => setV({ ...v, rivals: [...v.rivals, { name: "", link: "", about: "", differs: "" }] })}>Add competitor</button></div>
          {v.rivals.length ? <div className="cards">{v.rivals.map((r, n) => { const put = (p: Partial<typeof r>) => set({ rivals: v.rivals.map((x, i) => (i === n ? { ...x, ...p } : x)) }); return (
            <div className="card" key={n}>
              <div className="between top"><input aria-label={`Competitor ${n + 1}`} maxLength={80} placeholder="Name" value={r.name} onChange={(e) => put({ name: e.target.value })} /><button type="button" className="btn ghost icon" aria-label={`Remove competitor ${n + 1}`} onClick={() => set({ rivals: v.rivals.filter((_, i) => i !== n) })}><Icon name="close" size={16} /></button></div>
              <input aria-label={`Website of competitor ${n + 1}`} inputMode="url" maxLength={500} placeholder="theirwebsite.com" value={r.link} onChange={(e) => put({ link: e.target.value })} />
              <textarea aria-label={`What competitor ${n + 1} does`} rows={2} maxLength={400} placeholder="What they do" value={r.about} onChange={(e) => put({ about: e.target.value })} />
              <textarea aria-label={`How you differ from competitor ${n + 1}`} rows={2} maxLength={400} placeholder="How you differ" value={r.differs} onChange={(e) => put({ differs: e.target.value })} />
            </div>); })}</div> : <p className="muted">None yet. WePosted looks for them when it analyses your website.</p>}
        </section>
        <section className="section">
          <div className="between"><div><h2>Topics</h2><p className="meta">What you&apos;ll keep coming back to</p></div>
            <button type="button" className="btn small" disabled={v.topics.length >= 8} onClick={() => setV({ ...v, topics: [...v.topics, { name: "", why: "" }] })}>Add topic</button></div>
          {!v.topics.length && <p className="muted">Your website didn&apos;t point to clear topics. Add two or three you know well.</p>}
          {v.topics.map((t, n) => (
            <div className="topic" key={n}>
              <input aria-label={`Topic ${n + 1}`} maxLength={60} placeholder="Building in public" value={t.name} onChange={(e) => rename(n, e.target.value)} />
              <textarea aria-label={`Why topic ${n + 1} fits`} rows={1} maxLength={400} placeholder="Why your readers care" value={t.why} onChange={(e) => set({ topics: v.topics.map((x, i) => (i === n ? { ...x, why: e.target.value } : x)) })} />
              <button type="button" className="btn ghost icon" aria-label={`Remove topic ${n + 1}`} onClick={() => set({ topics: v.topics.filter((_, i) => i !== n) })}><Icon name="close" size={16} /></button>
            </div>
          ))}
        </section>
        <section className="section">
          <div className="between"><div><h2>Post ideas</h2><p className="meta">New posts are written from these, first one first. After that, WePosted finds more on your website.</p></div>
            <label className="actions meta">Posts a week<select value={v.perWeek} onChange={(e) => set({ perWeek: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n}>{n}</option>)}</select></label></div>
          {!v.ideas.length && <div className="empty"><b>No ideas left</b><p>That&apos;s fine: WePosted looks for new ones on your website when it writes the next posts.</p></div>}
          <div className="cards">{v.ideas.map((idea, n) => (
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
      {again && <Dialog title="Start from another website" onClose={() => setAgain(false)}><p className="muted">This replaces the strategy on this page and puts the agents to work on the new site. Drafts you already have stay.</p><SourceForm ask initial={v.source} /></Dialog>}
      {approving && <Confirm title="Approve this strategy?" confirm="Approve" onClose={() => setApproving(false)}
        body={<p>Who you are, who it&apos;s for and how you sound replace what&apos;s in your brand voice, so new drafts follow them. The topics become content pillars. Nothing is published.</p>}
        action={async () => { await save.flush(); const { strategy: s } = await api<Reply>("POST", "/strategy/approve"); setV((x) => ({ ...x, approvedAt: s.approvedAt })); toast("Approved. Your agents follow it from now on."); }} />}
    </>
  );
}
