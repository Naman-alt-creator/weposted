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
type Editable = Pick<Strategy, "about" | "audience" | "tone" | "message" | "topics" | "perWeek" | "ideas" | "model" | "features" | "voice" | "marketing" | "rivals" | "category" | "cta" | "position" | "customers" | "messages" | "doubts" | "channels" | "month">;

/** A website in, one page to read, change and approve. */
const KIND = { help: "Helps the reader", story: "Story", product: "Your product" };

export function StrategyPage({ strategy, website }: { strategy: Strategy | null; website: string }) {
  if (!strategy) return <><Head title="Strategy" /><div className="page mid"><div className="narrow section"><p className="muted">Give WePosted your website. It works out what you sell, who it&apos;s for and what to do first, and your agents start from that. You can change all of it.</p><SourceForm initial={website} /></div></div></>;
  return <Plan key={String(strategy.createdAt)} strategy={strategy} />;
}

/** A list written one item per line. */
function Lines({ id, label, help, value, max, onChange }: { id: string; label: string; help: string; value: string[]; max: number; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join("\n"));
  return <div className="field"><label htmlFor={id}>{label}</label><textarea id={id} rows={4} aria-describedby={`${id}-help`} value={text} onChange={(e) => { setText(e.target.value); onChange(e.target.value.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, max)); }} /><span className="help" id={`${id}-help`}>{help}</span></div>;
}

type Field = { key: string; label: string; short?: boolean; choices?: readonly string[]; /** One item per line. */ list?: boolean };
type Row = Record<string, string | string[]>;
/** A list of the same few fields, to change, add to and take from. */
function Rows<T extends object>({ title, help, one, fields, value, max, onChange }: { title: string; help: string; one: string; fields: Field[]; value: T[]; max: number; onChange: (v: T[]) => void }) {
  const [rows, setRows] = useState(value as Row[]); // keeps a row that isn't filled in yet
  const text = (r: Row, f: Field) => { const x = r[f.key]; return Array.isArray(x) ? x.join("\n") : x ?? ""; };
  const put = (next: Row[]) => { setRows(next); onChange(next.filter((r) => fields.filter((f) => f.short).every((f) => text(r, f).trim())).map((r) => Object.fromEntries(Object.entries(r).map(([k, x]) => [k, Array.isArray(x) ? x.map((l) => l.trim()).filter(Boolean) : x]))) as T[]); };
  return (
    <section className="section">
      <div className="between"><div><h2>{title}</h2><p className="meta">{help}</p></div><button type="button" className="btn small" disabled={rows.length >= max} onClick={() => setRows([...rows, Object.fromEntries(fields.map((f) => [f.key, f.list ? [] : f.choices?.[1] ?? ""]))])}>Add</button></div>
      {rows.length ? <div className="cards">{rows.map((r, n) => (
        <div className="card" key={n}>{fields.map((f, k) => { const name = `${f.label}, ${one} ${n + 1}`, set = (x: string) => put(rows.map((y, i) => (i === n ? { ...y, [f.key]: f.list ? x.split("\n") : x } : y))); const field = f.choices ? <label key={f.key} className="actions meta">{f.label}<select aria-label={name} value={text(r, f)} onChange={(e) => set(e.target.value)}>{f.choices.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}</select></label>
          : f.short ? <input key={f.key} aria-label={name} maxLength={200} placeholder={f.label} value={text(r, f)} onChange={(e) => set(e.target.value)} /> : <label key={f.key} className="field small"><span className="meta">{f.label}</span><textarea aria-label={name} rows={2} maxLength={f.list ? 1500 : 400} value={text(r, f)} onChange={(e) => set(e.target.value)} /></label>;
          return k ? field : <div key={f.key} className="between top">{field}<button type="button" className="btn ghost icon" aria-label={`Remove ${one} ${n + 1}`} onClick={() => put(rows.filter((_, i) => i !== n))}><Icon name="close" size={16} /></button></div>; })}</div>
      ))}</div> : <p className="muted">None yet.</p>}
    </section>
  );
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
  const area = (key: "about" | "audience" | "tone" | "message" | "model" | "position" | "category" | "cta", label: string, placeholder: string, max: number) => (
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
            {area("position", "Why someone picks you", "Who it's for, what it is and why this one", 1000)}
            {area("tone", "How you sound", "Plain and warm. Short sentences. No hype.", 1000)}
            {area("model", "How it makes money", "A monthly subscription, with a free trial", 1000)}
            {area("category", "What kind of product it is", "Bookkeeping software for freelancers", 100)}
            {area("cta", "What you ask visitors to do", "Start a free trial", 100)}
            <Lines id="features" label="What it does" help="One per line" max={20} value={v.features} onChange={(features) => set({ features })} />
            <Lines id="voice" label="Rules for sounding like you" help="One per line. Every draft follows them." max={20} value={v.voice} onChange={(voice) => set({ voice })} />
            <Lines id="marketing" label="What to do first" help="One per line, most important first" max={10} value={v.marketing} onChange={(marketing) => set({ marketing })} />
          </div>
        </section>
        <Rows title="Who to win first" one="customer" help="The most likely customer first" max={6} value={v.customers} onChange={(customers) => set({ customers })} fields={[{ key: "who", label: "Who", short: true }, { key: "now", label: "What they do today, and what is hard about it" }, { key: "trigger", label: "What makes them start looking" }]} />
        <Rows title="What to tell them" one="message" help="One thing for each kind of customer. The agents lean on these." max={8} value={v.messages} onChange={(messages) => set({ messages })} fields={[{ key: "say", label: "What to say", short: true }, { key: "who", label: "To whom" }, { key: "proof", label: "What backs it up" }]} />
        <Rows title="When they hesitate" one="doubt" help="What holds a buyer back, and your honest answer" max={8} value={v.doubts} onChange={(doubts) => set({ doubts })} fields={[{ key: "doubt", label: "Their doubt", short: true }, { key: "answer", label: "Your answer" }]} />
        <Rows title="Where to spend your time" one="place" help="Best first" max={10} value={v.channels} onChange={(channels) => set({ channels })} fields={[{ key: "name", label: "Where", short: true }, { key: "why", label: "Why there" }, { key: "effort", label: "Effort", choices: ["low", "medium", "high"] }]} />
        <Rows title="The first weeks" one="week" help="In order" max={6} value={v.month} onChange={(month) => set({ month })} fields={[{ key: "focus", label: "What the week is about", short: true }, { key: "steps", label: "What to do, one per line", list: true }]} />
        <section className="section" id="competitors">
          <div className="between"><div><h2>Competitors</h2><p className="meta">Who buyers compare you with. The agents use this to say how you differ, never to talk them down.</p></div>
            <button type="button" className="btn small" disabled={v.rivals.length >= 10} onClick={() => setV({ ...v, rivals: [...v.rivals, { name: "", link: "", about: "", differs: "" }] })}>Add competitor</button></div>
          {v.rivals.length ? <div className="cards">{v.rivals.map((r, n) => { const put = (p: Partial<typeof r>) => set({ rivals: v.rivals.map((x, i) => (i === n ? { ...x, ...p } : x)) }); return (
            <div className="card" key={n}>
              <div className="between top"><input aria-label={`Competitor ${n + 1}`} maxLength={80} placeholder="Name" value={r.name} onChange={(e) => put({ name: e.target.value })} /><button type="button" className="btn ghost icon" aria-label={`Remove competitor ${n + 1}`} onClick={() => set({ rivals: v.rivals.filter((_, i) => i !== n) })}><Icon name="close" size={16} /></button></div>
              <input aria-label={`Website of competitor ${n + 1}`} inputMode="url" maxLength={500} placeholder="theirwebsite.com" value={r.link} onChange={(e) => put({ link: e.target.value })} />
              <textarea aria-label={`What competitor ${n + 1} does`} rows={2} maxLength={400} placeholder="What they do" value={r.about} onChange={(e) => put({ about: e.target.value })} />
              <input aria-label={`What competitor ${n + 1} costs`} maxLength={200} placeholder="What it costs" value={r.price ?? ""} onChange={(e) => put({ price: e.target.value })} />
              <textarea aria-label={`How you differ from competitor ${n + 1}`} rows={2} maxLength={400} placeholder="How you differ" value={r.differs} onChange={(e) => put({ differs: e.target.value })} />
            </div>); })}</div> : <p className="muted">None yet. WePosted looks for them when it analyses your website.</p>}
        </section>
        <section className="section" id="topics">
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
          <div className="between"><div><h2>Post ideas</h2><p className="meta">New posts are written from these, first one first. Most help the reader, and about one in five is about your product.</p></div>
            <label className="actions meta">Posts a week<select value={v.perWeek} onChange={(e) => set({ perWeek: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n}>{n}</option>)}</select></label></div>
          {!v.ideas.length && <div className="empty"><b>No ideas left</b><p>That&apos;s fine: WePosted finds new ones in what your readers ask and on your website when it writes the next posts.</p></div>}
          <div className="cards">{v.ideas.map((idea, n) => (
            <article className="card" key={n}>
              <div className="between top"><span className="actions">{idea.kind && <span className="tag plain">{KIND[idea.kind]}</span>}<span className="tag plain">{idea.topic || "No topic"}</span></span>
                <button type="button" className="btn ghost icon small" aria-label={`Remove idea ${n + 1}`} disabled={!!busy} onClick={() => set({ ideas: v.ideas.filter((_, i) => i !== n) })}><Icon name="close" size={16} /></button></div>
              <textarea aria-label={`Idea ${n + 1}`} rows={1} maxLength={300} value={idea.title} onChange={(e) => set({ ideas: v.ideas.map((x, i) => (i === n ? { ...x, title: e.target.value } : x)) })} />
              {idea.angle && <p className="muted">{idea.angle}</p>}
              {!!idea.points?.length && <ul className="points muted">{idea.points.map((l) => <li key={l}>{l}</li>)}</ul>}
              {idea.example && <p className="muted">Example: {idea.example}</p>}
              {idea.lines.some((l) => l !== idea.title) && <blockquote className="meta">{idea.lines.map((l) => <p key={l}>{l}</p>)}</blockquote>}
              <div>{idea.postId ? <a className="btn small" href={`/compose/${idea.postId}`}>Open the draft</a> : <button type="button" className="btn small" disabled={!!busy} onClick={() => write(n)}>{busy === `write${n}` ? "Writing…" : "Write this post"}</button>}</div>
            </article>
          ))}</div>
        </section>
      </div></div>
      {again && <Dialog title="Start from another website" onClose={() => setAgain(false)}><p className="muted">This replaces the strategy on this page and puts the agents to work on the new site. Drafts you already have stay.</p><SourceForm ask initial={v.source} /></Dialog>}
      {approving && <Confirm title="Approve this strategy?" confirm="Approve" onClose={() => setApproving(false)}
        body={<p>Who you are, who it&apos;s for and how you sound replace what&apos;s in your brand voice, so new drafts follow them. Nothing is published.</p>}
        action={async () => { await save.flush(); const { strategy: s } = await api<Reply>("POST", "/strategy/approve"); setV((x) => ({ ...x, approvedAt: s.approvedAt })); toast("Approved. Your agents follow it from now on."); }} />}
    </>
  );
}
