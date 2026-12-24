"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, messageOf } from "../api";
import { useAction, useToast } from "../feedback";
import { nameOf, needsPerson, STATUS } from "../format";
import { Glyph } from "../icons";
import { PostMenu } from "../post-menu";
import type { Account, PlatformInfo, Post, Version } from "../types";
import { Assist } from "./assist";
import { SAVE_TEXT, useAutosave } from "./autosave";
import { MediaPicker, type File_ } from "./media";
import { Publish } from "./publish";
import { VersionPane } from "./version-pane";

type Adapted = { versions: Version[]; skipped: { platform: string; reason: string }[]; failed: { platform: string; reason: string }[] };

export function Editor({ post, accounts, platforms, timezone, open, on }: { post: Post; accounts: Account[]; platforms: PlatformInfo[]; timezone: string; open?: string; on?: string }) {
  const [title, setTitle] = useState(post.title);
  const [body, setBody] = useState(post.body);
  const [files, setFiles] = useState<File_[]>(post.media);
  const [versions, setVersions] = useState(post.versions);
  const [tab, setTab] = useState(open && post.versions.some((v) => v.id === open) ? open : post.versions[0]?.id);
  const connected = platforms.filter((p) => accounts.some((a) => a.platform === p.id));
  const [targets, setTargets] = useState(() => (connected.length ? connected : platforms).map((p) => p.id));
  const [direction, setDirection] = useState("");
  const [writing, setWriting] = useState<string[]>([]);
  const [kept, setKept] = useState<Adapted["skipped"]>([]);
  const [rounds, setRounds] = useState<Record<string, number>>({}); // redraws a version whose text was replaced
  const { busy, run } = useAction();
  const toast = useToast();
  const flushPane = useRef<() => Promise<void>>(async () => {}); // saves what was just typed in the open version

  const put = useCallback((list: Version[]) => setVersions((old) => [...old.map((v) => list.find((n) => n.id === v.id) ?? v), ...list.filter((n) => !old.some((v) => v.id === n.id))]), []);
  const refresh = useCallback(async () => { const p = await api<Post>("GET", `/posts/${post.id}`); setVersions(p.versions); }, [post.id]);
  const save = useAutosave<{ title: string; body: string; mediaIds: string[] }>(async (patch) => {
    const p = await api<Post>("PATCH", `/posts/${post.id}`, patch);
    // Only whether they're out of date can have changed; the versions' own text may be newer here.
    setVersions((old) => old.map((v) => ({ ...v, outdated: p.versions.find((n) => n.id === v.id)?.outdated ?? v.outdated })));
  });

  const publishing = versions.some((v) => v.status === "publishing");
  useEffect(() => {
    if (!publishing) return;
    const t = setInterval(() => { refresh().catch(() => {}); }, 2500);
    return () => clearInterval(t);
  }, [publishing, refresh]);

  const adapt = (ids: string[], overwrite = false) => run("adapt", async () => {
    await Promise.all([save.flush(), flushPane.current()]);
    setKept((k) => k.filter((x) => !ids.includes(x.platform)));
    setWriting(ids);
    // One request each, so every platform shows up as soon as it's written.
    await Promise.all(ids.map(async (id) => {
      try {
        const r = await api<Adapted>("POST", `/posts/${post.id}/adapt`, { platforms: [id], overwrite, ...(direction.trim() ? { instruction: direction } : {}) });
        put(r.versions);
        setKept((k) => [...k, ...r.skipped]);
        r.failed.forEach((f) => toast(`${platforms.find((p) => p.id === id)?.name}: ${f.reason}`, true));
        r.versions.forEach((v) => setRounds((n) => ({ ...n, [v.id]: (n[v.id] ?? 0) + 1 })));
        if (r.versions[0]) setTab((t) => t ?? r.versions[0].id);
      } catch (e) { toast(messageOf(e), true); } finally { setWriting((w) => w.filter((x) => x !== id)); }
    }));
  });
  const addVersion = (p: PlatformInfo, accountId?: string) => run("add", async () => { await save.flush(); const v = await api<Version>("POST", `/posts/${post.id}/versions`, { platform: p.id, accountId }); put([v]); setTab(v.id); });

  const current = versions.find((v) => v.id === tab) ?? versions[0];
  const info = (id: string) => platforms.find((p) => p.id === id);
  const ordered = [...versions].sort((a, b) => platforms.findIndex((p) => p.id === a.platform) - platforms.findIndex((p) => p.id === b.platform));
  const spare = current && accounts.find((a) => a.platform === current.platform && !versions.some((v) => v.account?.id === a.id));
  const old = versions.filter((v) => v.outdated && v.status === "draft");

  return (
    <>
      <div className="head">
        <h1 className="clip" style={{ maxWidth: "100%" }}>{nameOf({ title, body })}</h1>
        <PostMenu id={post.id} title={nameOf({ title, body })} after="/create" />
      </div>
      <div className="editor">
        <div className="original">
          <div className="count"><h2>Original</h2>{save.state === "failed" ? <button className="link" onClick={() => save.flush().catch((e) => toast(messageOf(e), true))}>Not saved. Try again</button> : <span className="meta" role="status">{SAVE_TEXT[save.state]}</span>}</div>
          <input className="title-input" aria-label="Title" placeholder="Title (optional)" maxLength={300} value={title} onChange={(e) => { setTitle(e.target.value); save.change({ title: e.target.value }); }} />
          <textarea className="writing" aria-label="Original text" placeholder="Say what you mean here first. WePosted reshapes it for each platform." value={body} maxLength={100000} onChange={(e) => { setBody(e.target.value); save.change({ body: e.target.value }); }} />
          <Assist text={body} onUse={(t) => { setBody(t); save.change({ body: t }); }} />
          <MediaPicker files={files} onChange={(f) => { setFiles(f); if (f.map((x) => x.id).join() !== files.map((x) => x.id).join()) save.change({ mediaIds: f.map((x) => x.id) }); }} />

          <form className="card section" onSubmit={(e) => { e.preventDefault(); adapt(targets); }}>
            <h3>Adapt it for</h3>
            <div className="targets">{platforms.map((p) => (
              <label className="check" key={p.id}><input type="checkbox" checked={targets.includes(p.id)} onChange={(e) => setTargets(e.target.checked ? [...targets, p.id] : targets.filter((x) => x !== p.id))} /><span className="clip">{p.name}</span></label>
            ))}</div>
            {!connected.length && <p className="muted">You can write versions now and <Link className="link" href="/settings">connect accounts</Link> before publishing.</p>}
            <input aria-label="Extra direction" maxLength={2000} value={direction} placeholder="Extra direction (optional)" onChange={(e) => setDirection(e.target.value)} />
            <button className="btn primary wide" disabled={!!busy || !targets.length || !body.trim()}>{busy === "adapt" ? `Writing ${writing.length} of ${targets.length}…` : versions.length ? "Adapt again" : "Write versions"}</button>
            {kept.map((k) => <p key={k.platform} className="muted">{info(k.platform)?.name}: {/overwrite/.test(k.reason) ? <>kept, because you edited it. <button type="button" className="link" disabled={!!busy} onClick={() => adapt([k.platform], true)}>Replace it</button></> : k.reason}</p>)}
          </form>
        </div>

        <div className="stack">
          {current && info(current.platform) ? (
            <div className="window">
              <div className="files" role="tablist" aria-label="Versions">
                {ordered.map((v) => <button key={v.id} role="tab" aria-selected={v.id === current.id} onClick={() => setTab(v.id)}><Glyph id={v.platform} name={v.platformName} bare />{v.platformName}{ordered.filter((x) => x.platform === v.platform).length > 1 && v.account ? ` ${v.account.handle}` : ""}{(needsPerson(v.status) || !v.ready) && v.status !== "published" ? <span className="alert">{needsPerson(v.status) ? STATUS[v.status] : "fix"}</span> : v.status !== "draft" ? <span>{STATUS[v.status]}</span> : null}</button>)}
              </div>
              {old.some((v) => v.id === current.id) && <p className="pane" style={{ paddingBottom: 0, display: "block" }}>The original changed after this was written. <button className="link" disabled={!!busy} onClick={() => adapt([current.platform], current.edited)}>{current.edited ? "Write it again, replacing your edits" : "Write it again"}</button></p>}
              <VersionPane key={`${current.id}-${rounds[current.id] ?? 0}-${current.status}`} rewriting={writing.includes(current.platform)} flushRef={flushPane} v={current} platform={info(current.platform)!} accounts={accounts.filter((a) => a.platform === current.platform)} timezone={timezone} onSaved={(v) => put([v])} onDeleted={() => setVersions((l) => l.filter((v) => v.id !== current.id))} />
              {spare && <p className="pane" style={{ borderTop: "1px solid var(--line)" }}><span>Also posting as {spare.handle}? <button className="link" disabled={!!busy} onClick={() => addVersion(info(current.platform)!, spare.id)}>Add a version for that account</button></span></p>}
            </div>
          ) : (
            <div className="window"><div className="pane" style={{ minHeight: 280, alignContent: "center", justifyItems: "center", textAlign: "center" }}><h2>{writing.length ? "Writing your versions…" : "Your versions will open here"}</h2><p className="muted" style={{ maxWidth: "44ch" }}>{writing.length ? "Each one appears as soon as it's ready." : "Write the original, choose platforms and WePosted makes a version for each. You can edit them all separately."}</p></div></div>
          )}
          <Publish versions={ordered} timezone={timezone} on={on} before={() => flushPane.current()} onDone={refresh} />
        </div>
      </div>
    </>
  );
}
