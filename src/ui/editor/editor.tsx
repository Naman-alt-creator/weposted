"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, messageOf } from "../api";
import { useAction, useToast } from "../feedback";
import { nameOf, needsPerson, plural } from "../format";
import { Glyph, Icon } from "../icons";
import { takeIdea } from "../idea";
import { Menu } from "../menu";
import { PostMenu } from "../post-menu";
import { arrows } from "../tabs";
import { useBeforeClose, useWindow, WindowHead } from "../window";
import type { Account, Media, PlatformInfo, Post, Version, Workspace } from "../types";
import { Assist } from "./assist";
import { SAVE_TEXT, useAutosave } from "./autosave";
import { MediaPicker } from "./media";
import { Composer } from "./composer";
import { Publish } from "./publish";
import { VersionPane } from "./version-pane";

type Adapted = { versions: Version[]; skipped: { platform: string; reason: string }[]; failed: { platform: string; reason: string }[] };
type Saved = { title: string; body: string; mediaIds: string[]; firstComment: string };

export function Editor({ post, accounts, platforms, workspace, tones, open, on, media = [] }: { post: Post | null; accounts: Account[]; platforms: PlatformInfo[]; workspace: Workspace; tones: string[]; open?: string; on?: string; media?: Media[] }) {
  const [title, setTitle] = useState(post?.title ?? "");
  const [body, setBody] = useState(post?.body ?? "");
  const [files, setFiles] = useState(post?.media ?? media);
  const [comment, setComment] = useState(post?.firstComment ?? "");
  const [commenting, setCommenting] = useState(Boolean(comment));
  const [versions, setVersions] = useState(post?.versions ?? []);
  const connected = platforms.filter((p) => accounts.some((a) => a.platform === p.id));
  // A post goes to every connected channel. Leaving one out means removing its version, and that has to survive a reload.
  const [targets, setTargets] = useState(() => {
    if (post?.versions.length) return [...new Set(post.versions.map((v) => v.platform))];
    return connected.map((p) => p.id);
  });
  const [tab, setTab] = useState(open && versions.some((v) => v.id === open) ? open : versions[0]?.id);
  const [direction, setDirection] = useState("");
  const [directing, setDirecting] = useState(false);
  const { close } = useWindow();
  const [writing, setWriting] = useState<string[]>([]);
  const [kept, setKept] = useState<Adapted["skipped"]>([]);
  const [late, setLate] = useState(false); // the files changed after a version was approved
  const [rounds, setRounds] = useState<Record<string, number>>({}); // redraws a version whose text was replaced
  const [scheduling, setScheduling] = useState<boolean | string>(false); // true for every version, or the ID of one
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const id = useRef(post?.id);
  const [made, setMade] = useState(Boolean(post));
  const flushPane = useRef<() => Promise<void>>(async () => {}); // saves what was just typed in the open version
  const shown = useRef(versions);
  useEffect(() => { shown.current = versions; });

  const put = useCallback((list: Version[]) => setVersions((old) => [...old.map((v) => list.find((n) => n.id === v.id) ?? v), ...list.filter((n) => !old.some((v) => v.id === n.id))]), []);
  const refresh = useCallback(async () => { if (id.current) setVersions((await api<Post>("GET", `/posts/${id.current}`)).versions); }, []);
  // The post is made with the first thing worth keeping, so looking at an empty page leaves nothing behind.
  const save = useAutosave<Saved>(async (patch) => {
    if (!id.current) {
      const p = await api<Post>("POST", "/posts", patch);
      id.current = p.id;
      setMade(true);
      window.history.replaceState(null, "", `/compose/${p.id}`);
      return;
    }
    await flushPane.current();
    const p = await api<Post>("PATCH", `/posts/${id.current}`, patch);
    // Drafts take on the original's files, and its words where the text is the person's own. Those are drawn again.
    const files = (v: Version) => v.media.map((m) => m.id).join();
    const moved = p.versions.filter((n) => shown.current.some((v) => v.id === n.id && (files(v) !== files(n) || (n.own && !n.edited && v.content.text !== n.content.text)))).map((n) => n.id);
    setVersions((old) => old.map((v) => { const n = p.versions.find((x) => x.id === v.id); return !n ? v : moved.includes(v.id) ? n : { ...v, outdated: n.outdated, firstComment: n.firstComment, issues: n.issues, ready: n.ready }; }));
    if (moved.length) setRounds((r) => ({ ...r, ...Object.fromEntries(moved.map((v) => [v, (r[v] ?? 0) + 1])) }));
    if (patch.mediaIds && p.versions.some((v) => v.status === "scheduled")) setLate(true);
  });
  const { change, flush } = save;
  useBeforeClose(async () => { await Promise.all([flush(), flushPane.current()]); });
  const write = (text: string) => { setBody(text); change({ body: text }); };

  useEffect(() => {
    if (post) return;
    const idea = takeIdea();
    const start: Partial<Saved> = { ...(idea ? { body: idea } : {}), ...(media.length ? { mediaIds: media.map((m) => m.id) } : {}) };
    if (idea) setBody(idea);
    if (Object.keys(start).length) change({ ...start, firstComment: comment });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the page opens
  }, []);

  const publishing = versions.some((v) => v.status === "publishing");
  useEffect(() => {
    if (!publishing) return;
    const t = setInterval(() => { refresh().catch(() => {}); }, 2500);
    return () => clearInterval(t);
  }, [publishing, refresh]);

  const info = (p: string) => platforms.find((x) => x.id === p);
  const order = (p: string) => platforms.findIndex((x) => x.id === p);
  const chosen = [...targets].sort((a, b) => order(a) - order(b));
  const missing = chosen.filter((p) => !versions.some((v) => v.platform === p));
  const left = connected.filter((p) => !targets.includes(p.id));
  // One tab per version, plus one for each connected channel that has none yet.
  const tabs = [...versions.map((v) => ({ key: v.id, platform: v.platform, v })), ...missing.map((p) => ({ key: p, platform: p, v: undefined }))].sort((a, b) => order(a.platform) - order(b.platform));
  const current = tabs.find((t) => t.key === tab) ?? tabs[0];
  const version = current?.v;
  const replies = chosen.filter((p) => info(p)?.firstComment);
  const [titled, setTitled] = useState(Boolean(title));
  const canTitle = chosen.some((p) => info(p)?.formats.some((f) => f.needsTitle));
  const needsTitle = titled || chosen.some((p) => info(p)?.formats.every((f) => f.needsTitle));
  const waiting = versions.filter((v) => v.status === "draft" || v.status === "scheduled");
  const timed = !missing.length && waiting.every((v) => v.status === "scheduled");

  const adapt = (ids: string[], overwrite = false) => run("adapt", async () => {
    await Promise.all([flush(), flushPane.current()]);
    setKept((k) => k.filter((x) => !ids.includes(x.platform)));
    setWriting(ids);
    // One request each, so every platform shows up as soon as it's written.
    await Promise.all(ids.map(async (p) => {
      try {
        const r = await api<Adapted>("POST", `/posts/${id.current}/adapt`, { platforms: [p], overwrite, ...(direction.trim() ? { instruction: direction } : {}) });
        put(r.versions);
        setKept((k) => [...k, ...r.skipped]);
        r.failed.forEach((f) => toast(`${info(p)?.name}: ${f.reason}`, true));
        r.versions.forEach((v) => setRounds((n) => ({ ...n, [v.id]: (n[v.id] ?? 0) + 1 })));
        if (r.versions[0]) setTab((t) => (t === p ? r.versions[0].id : t));
      } catch (e) { toast(messageOf(e), true); } finally { setWriting((w) => w.filter((x) => x !== p)); }
    }));
  });
  /** The person's own words go out unchanged: no agent writes, and no draft is used. */
  const asIs = (ids: string[], then?: (v: Version) => void) => run("own", async () => {
    await Promise.all([flush(), flushPane.current()]);
    await Promise.all(ids.map(async (p) => {
      try {
        const v = await api<Version>("POST", `/posts/${id.current}/versions`, { platform: p });
        put([v]);
        setTab((t) => (t === p ? v.id : t));
        then?.(v);
      } catch (e) { toast(`${info(p)?.name}: ${messageOf(e)}`, true); }
    }));
  });
  const own = versions.length > 0 && versions.every((v) => v.own);
  const schedule = async () => {
    if (missing.length) await (own ? asIs(missing) : adapt(missing));
    else if (!(await run("save", async () => { await Promise.all([flush(), flushPane.current()]); return true; }))) return; // what was just typed is in what gets approved
    setScheduling(true);
  };

  const name = nameOf({ title, body });
  const adapted = versions.length > 0; // the second step: read what each agent wrote
  const agents = chosen.map((p) => info(p)?.name ?? p);
  const saved = !made ? (save.state === "saved" ? null : "Saving…")
    : save.state === "failed" ? <button className="link err" onClick={() => flush().catch((e) => toast(messageOf(e), true))}>Not saved. Try again</button>
      : <span role="status">{save.state !== "saved" ? "Saving…" : versions.some((v) => v.status !== "draft") ? "Saved" : "Saved in Drafts"}</span>;
  const add = (
    <Menu className="btn ghost small" label={<><Icon name="plus" size={14} />Add</>}>
      <div className="group">
        {canTitle && !needsTitle && <button type="button" className="opt" onClick={() => setTitled(true)}>Title</button>}
        {replies.length > 0 && <button type="button" className="opt" onClick={() => setCommenting(true)}>First comment</button>}
        <button type="button" className="opt" onClick={() => setDirecting(true)}>Directions for the agents</button>
      </div>
    </Menu>
  );
  // One picture goes to every channel, so it only gets a special shape when all of them want it.
  const wanted = new Set(targets.map((t) => info(t)?.pictures ?? "square")), shape = wanted.size === 1 ? [...wanted][0] : "square";
  const rewrite = version?.status === "draft" && <button type="button" className={`btn small${version.outdated ? "" : " ghost"}`} disabled={!!busy || !body.trim()} onClick={() => adapt([version.platform], version.edited)}>{writing.includes(version.platform) ? "Writing…" : version.edited ? "Write again, replacing my edits" : version.own ? `Have the ${info(version.platform)?.name} agent write it` : "Write again"}</button>;
  return (
    <>
      <WindowHead title={adapted ? name : "New post"} meta={saved}>{made && id.current && <PostMenu id={id.current} title={name} after="/drafts" />}</WindowHead>
      <div className="compose">
        <section>
          <h2>Your post</h2>
          <div className="sheet">
            {needsTitle && <input className="bare" aria-label="Title" placeholder="Title, for channels that show one" maxLength={300} value={title} onChange={(e) => { setTitle(e.target.value); change({ title: e.target.value }); }} />}
            <textarea aria-label="Your post" autoFocus={!post} placeholder="What do you want to say?" value={body} maxLength={100000} onChange={(e) => write(e.target.value)} />
            <MediaPicker files={files} text={body} shape={shape} onChange={(f) => { setFiles(f as Media[]); if (f.map((x) => x.id).join() !== files.map((x) => x.id).join()) change({ mediaIds: f.map((x) => x.id) }); }}
              bar={(media) => <Assist text={body} tones={tones.length ? tones : undefined} onUse={write} start={<>{media}{add}</>} end={body.trim() && `${[...body].length.toLocaleString("en-US")} characters`} />} />
          </div>
          {commenting && replies.length > 0 && (
            <div className="field"><label htmlFor="comment">First comment</label><textarea id="comment" style={{ minHeight: 64 }} maxLength={2000} value={comment} placeholder="A link or a question" onChange={(e) => { setComment(e.target.value); change({ firstComment: e.target.value }); }} />
              <div className="between"><span className="help">Posted as a reply on {replies.map((p) => info(p)!.name).join(" and ")}. Other channels don&apos;t let apps comment.</span><button type="button" className="link quiet" onClick={() => { setCommenting(false); if (comment) { setComment(""); change({ firstComment: "" }); } }}>Remove</button></div></div>
          )}
          {directing && <div className="field"><label htmlFor="direction">Directions for the agents</label><input id="direction" maxLength={2000} value={direction} placeholder="Keep the numbers, drop the jokes" onChange={(e) => setDirection(e.target.value)} />{adapted && <span className="help">Used the next time one writes.</span>}</div>}
        </section>

        <aside aria-label="How it will look">
          {tabs.length > 0 && <div className="tabs" role="tablist" aria-label="Channels" onKeyDown={arrows}>
            {tabs.map((t) => <button key={t.key} type="button" role="tab" aria-selected={t === current} tabIndex={t === current ? 0 : -1} onClick={() => setTab(t.key)}><Glyph id={t.platform} name={info(t.platform)?.name ?? t.platform} bare />{info(t.platform)?.name}{t.v && tabs.filter((x) => x.platform === t.platform).length > 1 ? ` ${t.v.account?.handle ?? ""}` : ""}{t.v && t.v.status !== "published" && t.v.status !== "publishing" && (needsPerson(t.v.status) || !t.v.ready) && <span className="err" title="Needs a fix">●<span className="sr">needs a fix</span></span>}</button>)}
          </div>}
          {!tabs.length && <div className="empty"><b>Nowhere to post yet</b><p>Connect a channel and you&apos;ll see your post here, the way it looks there.</p></div>}
          {version && info(version.platform) ? (
            <>
              {version.outdated && version.status === "draft" && <p className="meta warn">Your post changed after this was written.</p>}
              {version.status === "scheduled" && (version.outdated || late) && <p className="meta warn">Your post changed after you approved this. It still goes out as you see it here.</p>}
              <VersionPane key={`${version.id}-${rounds[version.id] ?? 0}-${version.status}`} original={body} rewriting={writing.includes(version.platform)} again={rewrite} flushRef={flushPane} onSchedule={() => setScheduling(version.id)} v={version} platform={info(version.platform)!} accounts={accounts.filter((a) => a.platform === version.platform)} timezone={workspace.timezone} onSaved={(v) => put([v])} onDeleted={() => { setVersions((l) => l.filter((v) => v.id !== version.id)); if (versions.filter((v) => v.platform === version.platform).length === 1) setTargets((t) => t.filter((x) => x !== version.platform)); }} />
            </>
          ) : current && (
            <>
              <Composer v={{ platform: current.platform, platformName: info(current.platform)!.name, format: info(current.platform)!.formats[0].id, body: "single", content: { title, text: body, parts: [] }, files, account: accounts.find((a) => a.platform === current.platform) ?? null, titled: false }}
                onPost={body.trim() && !busy ? () => asIs([current.platform], (v) => setScheduling(v.id)) : undefined} />
              {writing.includes(current.platform) ? <p role="status">The {info(current.platform)?.name} agent is writing…</p>
                : !adapted ? <p className="meta">This is your own text, until the {info(current.platform)?.name} agent writes its version.</p>
                : <div className="between"><button type="button" className="btn small ghost" disabled={!!busy || !body.trim()} onClick={() => asIs([current.platform])}>Use my text as it is</button><button type="button" className="btn small" disabled={!!busy || !body.trim()} onClick={() => adapt([current.platform])}>Have the {info(current.platform)?.name} agent write it</button></div>}
            </>
          )}
          {left.length > 0 && <p className="meta">Add to this post: {left.map((p, i) => <span key={p.id}>{i > 0 && ", "}<button type="button" className="link" aria-label={`Add ${p.name}`} onClick={() => { setTargets((t) => [...t, p.id]); setTab(p.id); }}>{p.name}</button></span>)}</p>}
          {kept.filter((k) => !/overwrite/.test(k.reason)).map((k) => <p key={k.platform} className="meta">{info(k.platform)?.name}: {k.reason}</p>)}
        </aside>
      </div>
      <footer className="window-foot">
        <span className="who meta">{adapted ? (!waiting.length ? "" : timed ? "Each version goes out at its time." : "Nothing goes out until you approve it.") : chosen.length ? <><span className="glyphs">{chosen.slice(0, 8).map((p) => <Glyph key={p} id={p} name={info(p)?.name ?? p} size="s" />)}</span>{writing.length ? <span role="status">Writing…</span> : chosen.length === 1 ? `The ${agents[0]} agent writes its version` : `${agents.length} agents each write their own version`}</> : connected.length ? "" : "Your post goes to every channel you connect."}</span>
        {!connected.length && !adapted ? <Link className="btn primary" href="/channels">Connect a channel</Link>
          : !adapted ? <span className="actions"><button type="button" className="btn ghost" disabled={!!busy || !body.trim() || !chosen.length} onClick={() => asIs(chosen)}>{busy === "own" ? "Getting it ready…" : "Use my text as it is"}</button><button type="button" className="btn primary" disabled={!!busy || !body.trim() || !chosen.length} onClick={() => adapt(chosen)}>{writing.length ? `Writing ${plural(writing.length, "version")}…` : chosen.length > 1 ? `Write for ${chosen.length} channels` : `Write for ${agents[0] ?? "your channel"}`}</button></span>
            : (waiting.length > 0 || missing.length > 0) && <button type="button" className={`btn${timed ? "" : " primary"}`} disabled={!!busy || !body.trim()} onClick={schedule}>{writing.length ? `Writing ${plural(writing.length, "version")}…` : timed ? "Change the time" : "Approve"}</button>}
      </footer>
      {scheduling && waiting.length > 0 && <Publish versions={tabs.flatMap((t) => (t.v && (scheduling === true || scheduling === t.v.id) ? [t.v] : []))} timezone={workspace.timezone} on={on} before={() => flushPane.current()} onClose={() => setScheduling(false)} onDone={async (all) => { await refresh(); if (all && scheduling === true) close(); else router.refresh(); }} />}
    </>
  );
}
