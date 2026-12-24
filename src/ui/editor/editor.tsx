"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, messageOf } from "../api";
import { useAction, useToast } from "../feedback";
import { nameOf, needsPerson, plural } from "../format";
import { Head } from "../head";
import { Glyph, Icon } from "../icons";
import { takeIdea } from "../idea";
import { Menu } from "../menu";
import { PostMenu } from "../post-menu";
import type { Account, Media, PlatformInfo, Post, PostingSet, Version, Workspace } from "../types";
import { Assist } from "./assist";
import { SAVE_TEXT, useAutosave } from "./autosave";
import { MediaPicker } from "./media";
import { Preview } from "./preview";
import { Publish } from "./publish";
import { VersionPane } from "./version-pane";

type Adapted = { versions: Version[]; skipped: { platform: string; reason: string }[]; failed: { platform: string; reason: string }[] };
type Saved = { title: string; body: string; mediaIds: string[]; pillar: string; firstComment: string };
const withSignature = (body: string, text: string) => `${body.trimEnd()}${body.trim() ? "\n\n" : ""}${text}`;

export function Editor({ post, accounts, platforms, workspace, tones, open, on, set, media = [] }: { post: Post | null; accounts: Account[]; platforms: PlatformInfo[]; workspace: Workspace; tones: string[]; open?: string; on?: string; set?: PostingSet; media?: Media[] }) {
  const signature = set && workspace.signatures.find((s) => s.name === set.signature)?.text;
  const [title, setTitle] = useState(post?.title ?? "");
  const [body, setBody] = useState(post?.body ?? "");
  const [files, setFiles] = useState(post?.media ?? media);
  const [pillar, setPillar] = useState(post?.pillar ?? "");
  const [comment, setComment] = useState(post?.firstComment ?? set?.firstComment ?? "");
  const [commenting, setCommenting] = useState(Boolean(comment));
  const [versions, setVersions] = useState(post?.versions ?? []);
  const connected = platforms.filter((p) => accounts.some((a) => a.platform === p.id));
  const [targets, setTargets] = useState(() => {
    if (post?.versions.length) return [...new Set(post.versions.map((v) => v.platform))];
    return set ? set.platforms.filter((id) => platforms.some((p) => p.id === id)) : (connected.length ? connected : platforms).map((p) => p.id);
  });
  const [tab, setTab] = useState(open && versions.some((v) => v.id === open) ? open : versions[0]?.id);
  const [direction, setDirection] = useState("");
  const [directing, setDirecting] = useState(false);
  const [writing, setWriting] = useState<string[]>([]);
  const [kept, setKept] = useState<Adapted["skipped"]>([]);
  const [rounds, setRounds] = useState<Record<string, number>>({}); // redraws a version whose text was replaced
  const [scheduling, setScheduling] = useState(false);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const id = useRef(post?.id);
  const [made, setMade] = useState(Boolean(post));
  const flushPane = useRef<() => Promise<void>>(async () => {}); // saves what was just typed in the open version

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
    const p = await api<Post>("PATCH", `/posts/${id.current}`, patch);
    // The versions' own text may be newer here, so only take what the original decides.
    setVersions((old) => old.map((v) => { const n = p.versions.find((x) => x.id === v.id); return n ? { ...v, outdated: n.outdated, firstComment: n.firstComment, issues: n.issues, ready: n.ready } : v; }));
  });
  const { change, flush } = save;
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
  // One tab per version, plus one for each chosen channel that has none yet.
  const tabs = [...versions.map((v) => ({ key: v.id, platform: v.platform, v })), ...missing.map((p) => ({ key: p, platform: p, v: undefined }))].sort((a, b) => order(a.platform) - order(b.platform));
  const current = tabs.find((t) => t.key === tab) ?? tabs[0];
  const version = current?.v;
  const spare = version && accounts.find((a) => a.platform === version.platform && !versions.some((v) => v.account?.id === a.id));
  const replies = chosen.filter((p) => info(p)?.firstComment);
  const needsTitle = chosen.some((p) => info(p)?.formats.some((f) => f.needsTitle)) || Boolean(title);
  const waiting = versions.filter((v) => v.status === "draft" || v.status === "scheduled");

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
  const addVersion = (p: string, accountId: string) => run("add", async () => { await flush(); const v = await api<Version>("POST", `/posts/${id.current}/versions`, { platform: p, accountId }); put([v]); setTab(v.id); });
  const schedule = async () => { if (missing.length) await adapt(missing); setScheduling(true); };
  const toggle = (p: string, yes: boolean) => { setTargets(yes ? [...targets, p] : targets.filter((x) => x !== p)); if (yes) setTab(versions.find((v) => v.platform === p)?.id ?? p); };

  const name = nameOf({ title, body });
  const again = version && (version.outdated || direction.trim() || !version.edited);
  return (
    <>
      <Head title={made ? name : "New post"} meta={!made ? (save.state === "saved" ? (set ? `Using ${set.name}` : null) : "Draft · saving…") : save.state === "failed" ? <button className="link err" onClick={() => flush().catch((e) => toast(messageOf(e), true))}>Not saved. Try again</button> : <span role="status">{versions.some((v) => v.status !== "draft") ? "Changes " : "Draft · "}{SAVE_TEXT[save.state]}</span>}>
        {made && id.current && <PostMenu id={id.current} title={name} after="/drafts" />}
        <button type="button" className="btn" disabled={!!busy} onClick={() => run("leave", async () => { await Promise.all([flush(), flushPane.current()]); router.push("/drafts"); router.refresh(); })}>Save draft</button>
        <button type="button" className="btn primary" disabled={!!busy || !body.trim() || !chosen.length || (!missing.length && !waiting.length)} onClick={schedule}>{writing.length ? `Writing ${plural(writing.length, "version")}…` : "Schedule"}</button>
      </Head>
      <div className="compose">
        <section>
          <div>
            <p className="lead">Publish to</p>
            <div className="chips">{platforms.map((p) => {
              const fixed = versions.some((v) => v.platform === p.id);
              return <label className="chan" key={p.id} title={fixed ? "Remove its version to leave this channel out" : undefined}><input type="checkbox" checked={targets.includes(p.id) || fixed} disabled={fixed} onChange={(e) => toggle(p.id, e.target.checked)} /><Glyph id={p.id} name={p.name} bare />{p.name}</label>;
            })}</div>
            {!connected.length && <p className="meta" style={{ marginTop: 10 }}>You can write now and <Link className="link" href="/channels">connect channels</Link> before publishing.</p>}
          </div>
          <div className="sheet">
            {needsTitle && <input className="bare" aria-label="Title" placeholder="Title, for channels that use one" maxLength={300} value={title} onChange={(e) => { setTitle(e.target.value); change({ title: e.target.value }); }} />}
            <textarea aria-label="Your post" autoFocus={!post} placeholder="Say what you mean here first. WePosted reshapes it for each channel." value={body} maxLength={100000} onChange={(e) => write(e.target.value)} />
            <Assist text={body} tones={tones.length ? tones : undefined} onUse={write} end={`${[...body].length.toLocaleString("en-US")} characters`} />
          </div>
          <div className="chips" style={{ alignItems: "flex-start" }}>
            <MediaPicker files={files} chip onChange={(f) => { setFiles(f as Media[]); if (f.map((x) => x.id).join() !== files.map((x) => x.id).join()) change({ mediaIds: f.map((x) => x.id) }); }} />
            {replies.length > 0 && !commenting && <button type="button" className="chip add" onClick={() => setCommenting(true)}><Icon name="plus" size={14} />First comment</button>}
            {workspace.signatures.length ? <Menu className="chip add" label={<><Icon name="plus" size={14} />Signature</>}>{workspace.signatures.map((s) => <button key={s.name} type="button" className="opt" onClick={() => write(withSignature(body, s.text))}><span><b style={{ fontWeight: 500 }}>{s.name}</b><br /><span className="meta">{s.text}</span></span></button>)}</Menu>
              : <Link className="chip add" href="/settings/signatures"><Icon name="plus" size={14} />Signature</Link>}
            {workspace.pillars.length ? <Menu className={`chip${pillar ? " on" : " add"}`} label={<>{pillar ? `Pillar: ${pillar}` : "Pillar"}<Icon name="down" size={14} /></>}>{["", ...workspace.pillars].map((x) => <button key={x} type="button" className="opt" aria-current={x === pillar || undefined} onClick={() => { setPillar(x); change({ pillar: x }); }}>{x || "None"}</button>)}</Menu> : null}
            {!directing && <button type="button" className="chip add" onClick={() => setDirecting(true)}><Icon name="plus" size={14} />Direction for the AI</button>}
            {signature && !body.includes(signature) && <button type="button" className="chip add" onClick={() => write(withSignature(body, signature))}><Icon name="plus" size={14} />{set.signature}</button>}
          </div>
          {commenting && replies.length > 0 && (
            <div className="field"><label htmlFor="comment">First comment</label><textarea id="comment" style={{ minHeight: 64 }} maxLength={2000} value={comment} placeholder="A link or a question" onChange={(e) => { setComment(e.target.value); change({ firstComment: e.target.value }); }} />
              <div className="between"><span className="help">Posted as a reply right after the post on {replies.map((p) => info(p)!.name).join(" and ")}. The other channels don&apos;t let apps comment.</span><button type="button" className="link quiet" onClick={() => { setCommenting(false); if (comment) { setComment(""); change({ firstComment: "" }); } }}>Remove</button></div></div>
          )}
          {directing && <div className="field"><label htmlFor="direction">Direction for the AI</label><input id="direction" maxLength={2000} value={direction} placeholder="Keep the numbers, drop the jokes" onChange={(e) => setDirection(e.target.value)} /><span className="help">Used the next time a version is written.</span></div>}
        </section>

        <aside>
          <div className="between">
            <span className="meta">Preview, adapted per channel</span>
            {version && again && ["draft"].includes(version.status) && <button type="button" className="btn small" disabled={!!busy || !body.trim()} onClick={() => adapt([version.platform], version.edited)}>{writing.includes(version.platform) ? "Writing…" : version.edited ? "Replace my edits" : "Regenerate"}</button>}
          </div>
          {tabs.length ? (
            <div className="tabs" role="tablist" aria-label="Channels">
              {tabs.map((t) => <button key={t.key} type="button" role="tab" aria-selected={t === current} onClick={() => setTab(t.key)}><Glyph id={t.platform} name={info(t.platform)?.name ?? t.platform} bare />{info(t.platform)?.name}{t.v && tabs.filter((x) => x.platform === t.platform).length > 1 ? ` ${t.v.account?.handle ?? ""}` : ""}{t.v && t.v.status !== "published" && t.v.status !== "publishing" && (needsPerson(t.v.status) || !t.v.ready) && <span className="err" title="Needs a fix">●<span className="sr">needs a fix</span></span>}</button>)}
            </div>
          ) : <div className="empty"><p>Choose a channel to see your post there.</p></div>}
          {version && info(version.platform) ? (
            <>
              {version.outdated && version.status === "draft" && <div className="banner warned"><span>Your post changed after this was written.</span></div>}
              <VersionPane key={`${version.id}-${rounds[version.id] ?? 0}-${version.status}`} original={body} rewriting={writing.includes(version.platform)} flushRef={flushPane} v={version} platform={info(version.platform)!} accounts={accounts.filter((a) => a.platform === version.platform)} timezone={workspace.timezone} onSaved={(v) => put([v])} onDeleted={() => { setVersions((l) => l.filter((v) => v.id !== version.id)); if (versions.filter((v) => v.platform === version.platform).length === 1) setTargets((t) => t.filter((x) => x !== version.platform)); }} />
              {spare && <p className="meta">Also posting as {spare.handle}? <button className="link" disabled={!!busy} onClick={() => addVersion(version.platform, spare.id)}>Add a version for that account</button></p>}
            </>
          ) : current && (
            <>
              <Preview v={{ platform: current.platform, platformName: info(current.platform)!.name, body: "single", content: { title: "", text: body, parts: [] }, files, account: accounts.find((a) => a.platform === current.platform) ?? null, folds: false, mediaFirst: false, article: false }} />
              <div className="note"><span><b>Not adapted yet.</b> This is your original text. WePosted can rewrite it to fit {missing.length > 1 ? `your ${missing.length} channels` : info(current.platform)?.name}.</span>
                <div><button type="button" className="btn primary" disabled={!!busy || !body.trim()} onClick={() => adapt(missing)}>{writing.length ? `Writing ${plural(writing.length, "version")}…` : missing.length > 1 ? `Adapt for ${missing.length} channels` : `Adapt for ${info(current.platform)?.name}`}</button></div></div>
            </>
          )}
          {kept.filter((k) => !/overwrite/.test(k.reason)).map((k) => <p key={k.platform} className="meta">{info(k.platform)?.name}: {k.reason}</p>)}
        </aside>
      </div>
      {scheduling && waiting.length > 0 && <Publish versions={tabs.flatMap((t) => (t.v ? [t.v] : []))} timezone={workspace.timezone} on={on} timing={set?.timing} before={() => flushPane.current()} onClose={() => setScheduling(false)} onDone={async () => { await refresh(); router.refresh(); }} />}
    </>
  );
}
