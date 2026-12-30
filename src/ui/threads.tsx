"use client";
// What the Reddit agent finds, and the replies it drafts. Posting them is up to the person.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";
import { EveryPick } from "./every";
import { CopyButton, Dialog, useAction, useToast } from "./feedback";
import { date, plural } from "./format";
import { Icon } from "./icons";
import type { Reddit, Thread } from "./types";

export function Threads({ reddit: r, timezone }: { reddit: Reddit; timezone: string }) {
  const [words, setWords] = useState(r.words.join(", "));
  const [show, setShow] = useState<"new" | "replied">("new");
  const [adding, setAdding] = useState(false);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const typed = [...new Set(words.split(",").map((w) => w.trim()).filter(Boolean))].slice(0, 10);
  const saved = typed.join() === r.words.join();
  const list = r.threads.filter((t) => t.status === show);
  const find = () => run("find", async () => {
    if (!saved && typed.length) await api("PUT", "/reddit/words", { words: typed });
    const got = await api<Reddit & { found: number }>("POST", "/reddit/find");
    setWords(got.words.join(", "));
    toast(got.found ? `Found ${plural(got.found, "thread")}.` : "Nothing new this time.");
    router.refresh();
  });
  return (
    <section className="section">
      <div className="between"><div><h2>Threads worth answering</h2><p className="meta">It finds them and drafts the reply. You post it from your own account.</p></div>{r.assistant && r.threads.length > 0 && <EveryPick key={r.every} agent="reddit" every={r.every} label="Looks again" />}</div>
      <form className="field narrow" onSubmit={(e) => { e.preventDefault(); find(); }}>
        <label htmlFor="words">What to look for</label>
        <textarea id="words" rows={2} maxLength={800} placeholder="payroll for bakeries, alternative to …" value={words} onChange={(e) => setWords(e.target.value)} />
        <span className="help">{r.assistant ? "Up to 10 phrases with commas between them. Leave it empty and it works them out from your website." : "Finding threads needs an AI key on the server. You can still add one by its link."}</span>
        <div className="actions">{r.assistant && <button className="btn primary" disabled={!!busy}>{busy === "find" ? "Looking… up to a minute" : "Find threads"}</button>}<button type="button" className="btn" onClick={() => setAdding(true)}>Add a thread</button></div>
      </form>
      {r.threads.length > 0 && <div className="seg" role="group" aria-label="Show">{(["new", "replied"] as const).map((s) => <button key={s} type="button" aria-pressed={show === s} onClick={() => setShow(s)}>{s === "new" ? "To answer" : "Answered"}</button>)}</div>}
      {list.length > 0 ? <div className="cards">{list.map((t) => <One key={t.id} thread={t} on={!!r.assistant} timezone={timezone} />)}</div> : r.threads.length > 0 && <p className="muted">{show === "new" ? "You've been through them all." : "Threads you answer are kept here."}</p>}
      {adding && <Add onClose={() => setAdding(false)} />}
    </section>
  );
}

function Add({ onClose }: { onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const { busy, run } = useAction();
  const router = useRouter();
  return (
    <Dialog title="Add a thread" onClose={onClose}>
      <form className="section" onSubmit={(e) => { e.preventDefault(); run("add", async () => { await api("POST", "/reddit/threads", { url, title }); onClose(); router.refresh(); }); }}>
        <div className="field"><label htmlFor="t-url">Its link</label><input id="t-url" autoFocus required maxLength={500} placeholder="reddit.com/r/…/comments/…" value={url} onChange={(e) => setUrl(e.target.value)} /></div>
        <div className="field"><label htmlFor="t-title">Its title</label><input id="t-title" maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!!busy || !url.trim()}>{busy ? "Adding…" : "Add"}</button></div>
      </form>
    </Dialog>
  );
}

function One({ thread: first, on, timezone }: { thread: Thread; on: boolean; timezone: string }) {
  const [t, setT] = useState(first);
  const [open, setOpen] = useState(false);
  const { busy, run } = useAction();
  const router = useRouter();
  const mark = (status: Thread["status"]) => run(status, async () => { await api("PATCH", `/reddit/threads/${t.id}`, { status }); setOpen(false); router.refresh(); });
  const write = () => run("write", async () => { setT(await api("POST", `/reddit/threads/${t.id}/reply`, {})); setOpen(true); });
  return (
    <article className="card">
      <div className="between top"><div><p className="meta">{t.community}, found {date(t.createdAt, timezone)}</p><h3><a href={t.url} target="_blank" rel="noreferrer nofollow">{t.title}</a></h3></div>{t.fit === "strong" && t.status === "new" && <span className="tag plain ok">Strong fit</span>}</div>
      {t.asks && <p>{t.asks}</p>}{t.why && <p className="muted">{t.why}</p>}
      <div className="actions">
        {t.reply ? <button type="button" className="btn small" onClick={() => setOpen(true)}>Open the reply</button> : on && <button type="button" className="btn small" disabled={!!busy} onClick={write}>{busy === "write" ? "Reading the thread…" : "Draft a reply"}</button>}
        {t.status === "new" ? <button type="button" className="btn ghost small" disabled={!!busy} onClick={() => mark("hidden")}>Hide</button> : <button type="button" className="btn ghost small" disabled={!!busy} onClick={() => mark("new")}>Not answered yet</button>}
      </div>
      {open && <Dialog title={`Reply in ${t.community}`} closable large onClose={() => { setOpen(false); if (t.reply !== first.reply) run("save", () => api("PATCH", `/reddit/threads/${t.id}`, { reply: t.reply })); }}>
        <p className="muted">{t.title}</p>
        <div className="field"><label htmlFor="t-reply">Your reply</label><textarea id="t-reply" rows={8} maxLength={10_000} value={t.reply} onChange={(e) => setT({ ...t, reply: e.target.value })} /></div>
        {t.notes.length > 0 && <ul className="right warn-list">{t.notes.map((n) => <li key={n.message}><i className="dot" aria-hidden />{n.message}</li>)}</ul>}
        <div><h3>What {t.community} says about promotion</h3>{t.rules.length > 0 ? <ul className="right">{t.rules.map((x) => <li key={x}><Icon name="check" size={16} />{x}</li>)}</ul> : <p className="muted">It couldn&apos;t read the rules. Look at them before you post.</p>}</div>
        <div className="foot between"><button type="button" className="btn ghost" disabled={!!busy} onClick={write}>{busy === "write" ? "Writing…" : "Write another"}</button><span className="actions"><CopyButton className="btn" text={t.reply}>Copy</CopyButton><a className="btn" href={t.url} target="_blank" rel="noreferrer nofollow">Open the thread</a><button type="button" className="btn primary" disabled={!!busy} onClick={() => mark("replied")}>I posted it</button></span></div>
      </Dialog>}
    </article>
  );
}
