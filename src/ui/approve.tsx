"use client";
import { useEffect, useState } from "react";
import { Preview } from "./editor/preview";
import { useAction } from "./feedback";
import { when } from "./format";
import { Glyph } from "./icons";
import { Said } from "./approval-links";
import type { ForClient } from "./types";
import { ApiError } from "./api";

type One = ForClient["posts"][number]["versions"][number];
const NAME = "weposted:client-name";
const out = (v: One) => v.status === "published" || v.status === "publishing";

/** Someone reads each post as it will look, and answers. No account, and nothing else to see. */
export function ApprovePage({ token, page }: { token: string; page: ForClient }) {
  const [posts, setPosts] = useState(page.posts);
  const [name, setName] = useState("");
  useEffect(() => { try { setName(localStorage.getItem(NAME) ?? ""); } catch { /* storage is blocked */ } }, []);
  const all = posts.flatMap((p) => p.versions).filter((v) => !out(v));
  const left = all.filter((v) => !v.approval).length;
  const answered = (id: string, approval: One["approval"]) => setPosts((ps) => ps.map((p) => ({ ...p, versions: p.versions.map((v) => (v.id === id ? { ...v, approval } : v)) })));
  return (
    <>
      <div><h1>{page.name}</h1><p>{!all.length ? "These posts are already out." : left ? left === 1 ? "One post to look at. Approve it, or say what should change." : `${left} posts to look at. Approve each one, or say what should change.` : "Thank you, that's all of them. You can close this page."}</p></div>
      {all.length > 0 && <div className="field narrow"><label htmlFor="who">Your name</label><input id="who" autoComplete="name" maxLength={80} value={name} placeholder="So they know who answered" onChange={(e) => { setName(e.target.value); try { localStorage.setItem(NAME, e.target.value); } catch { /* storage is blocked */ } }} /></div>}
      {posts.map((p) => (
        <section className="section" style={{ gap: 24 }} key={p.id}>
          {posts.length > 1 && p.title && <h2>{p.title}</h2>}
          {p.versions.map((v) => <Card key={v.id} v={v} timezone={page.timezone} name={name.trim()} token={token} onAnswer={(a) => answered(v.id, a)} />)}
        </section>
      ))}
    </>
  );
}

function Card({ v, timezone, name, token, onAnswer }: { v: One; timezone: string; name: string; token: string; onAnswer: (a: One["approval"]) => void }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const { busy, run } = useAction();
  const answer = (decision: "approved" | "changes") => run(decision, async () => {
    if (!name) { document.getElementById("who")?.focus(); throw new ApiError("Add your name at the top first.", "invalid"); }
    const res = await fetch(`/api/approve/${encodeURIComponent(token)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ versionId: v.id, seen: v.seen, decision, name, note: decision === "changes" ? note : "" }) }).catch(() => { throw new ApiError("Can't send your answer. Check your connection and try again.", "network"); });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(data?.error?.message ?? "Your answer didn't arrive. Reload the page and try again.", "failed");
    setAsking(false);
    setNote("");
    onAnswer(data);
  });
  return (
    <article className="card" aria-label={v.platformName}>
      <div className="between"><span className="actions"><Glyph id={v.platform} name={v.platformName} /><b style={{ fontWeight: 500 }}>{v.platformName}</b></span>{v.scheduledAt && v.status === "scheduled" && <span className="meta">Goes out {when(v.scheduledAt, timezone)}</span>}</div>
      <Preview v={{ platform: v.platform, platformName: v.platformName, body: v.body, content: v.content, files: v.media, comment: v.firstComment, account: v.account, ...v.look }} />
      <Said v={v} />
      {out(v) ? <p className="muted">Already published.</p> : asking ? (
        <form className="section" onSubmit={(e) => { e.preventDefault(); answer("changes"); }}>
          <div className="field"><label htmlFor={`n-${v.id}`}>What should change?</label><textarea id={`n-${v.id}`} autoFocus required maxLength={2000} rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="actions"><button className="btn primary" disabled={!!busy || !note.trim()}>{busy ? "Sending…" : "Send"}</button><button type="button" className="btn ghost" onClick={() => setAsking(false)}>Cancel</button></div>
        </form>
      ) : (
        <div className="actions">
          {v.approval?.decision !== "approved" && <button type="button" className="btn primary" disabled={!!busy} onClick={() => answer("approved")}>{busy === "approved" ? "Sending…" : "Approve"}</button>}
          <button type="button" className="btn" disabled={!!busy} onClick={() => setAsking(true)}>{v.approval?.decision === "changes" ? "Change what I said" : "Ask for changes"}</button>
        </div>
      )}
    </article>
  );
}
