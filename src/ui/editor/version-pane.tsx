"use client";
import { useEffect, useState, type RefObject } from "react";
import { api, messageOf } from "../api";
import { ConfirmButton, CopyButton, useAction, useToast } from "../feedback";
import { needsPerson, when } from "../format";
import type { Account, PlatformInfo, Version } from "../types";
import { Assist } from "./assist";
import { SAVE_TEXT, useAutosave } from "./autosave";
import { MediaPicker, type File_ } from "./media";
import { Preview } from "./preview";
import { SettingsForm } from "./settings-form";

type Patch = { title?: string; text?: string; parts?: string[]; format?: string; mediaIds?: string[]; accountId?: string; settings?: Record<string, unknown> };

export function VersionPane({ v, platform, accounts, timezone, rewriting, flushRef, onSaved, onDeleted }: { v: Version; platform: PlatformInfo; accounts: Account[]; timezone: string; rewriting: boolean; flushRef: RefObject<() => Promise<void>>; onSaved: (v: Version) => void; onDeleted: () => void }) {
  const [content, setContent] = useState(v.content);
  const [formatId, setFormatId] = useState(v.format);
  const [files, setFiles] = useState<File_[]>(v.media);
  const [settings, setSettings] = useState(v.settings);
  const [accountId, setAccountId] = useState(v.account?.id ?? "");
  const [part, setPart] = useState(0);
  const [held, setHeld] = useState<Patch>({});
  const [link, setLink] = useState("");
  const { busy, run } = useAction();
  const toast = useToast();
  const save = useAutosave<Patch>(async (patch) => onSaved(await api<Version>("PATCH", `/versions/${v.id}`, patch)));

  useEffect(() => { flushRef.current = save.flush; return () => { flushRef.current = async () => {}; }; }, [flushRef, save.flush]);

  const locked = rewriting || v.status === "publishing" || v.status === "published";
  // A scheduled version is already approved, so its changes wait for a clear yes instead of saving as you type.
  const holds = v.status === "scheduled";
  const change = (patch: Patch) => (holds ? setHeld((h) => ({ ...h, ...patch })) : save.change(patch));
  const format = platform.formats.find((f) => f.id === formatId) ?? platform.formats[0];
  const max = format.maxText ?? platform.maxText;
  const write = (next: Partial<Version["content"]>) => { setContent((c) => ({ ...c, ...next })); change(next); };
  const parts = content.parts;
  const setParts = (next: string[]) => write({ parts: next });
  const pickFormat = (id: string) => {
    const to = platform.formats.find((f) => f.id === id)!;
    const patch: Patch = { format: id };
    if (to.body === "thread" && !parts.length) patch.parts = content.text.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
    if (to.body !== "thread" && format.body === "thread" && !content.text.trim()) patch.text = parts.join("\n\n");
    setFormatId(id);
    setContent((c) => ({ ...c, ...(patch.parts ? { parts: patch.parts } : {}), ...(patch.text !== undefined ? { text: patch.text } : {}) }));
    change(patch);
  };
  const act = (key: string, path: string, body: unknown = {}) => run(key, async () => { await save.flush(); onSaved(await api<Version>("POST", `/versions/${v.id}/${path}`, body)); });
  const counter = (i: number) => { const l = v.lengths[i]; return l && <span className={`meta${l.length > l.max ? " alert" : ""}`}>{l.length} of {l.max}</span>; };
  const thread = format.body === "thread";
  const active = Math.min(part, Math.max(parts.length - 1, 0));
  const account = accounts.find((a) => a.id === accountId);
  const finished = [content.title, thread ? parts.join("\n\n") : content.text].filter(Boolean).join("\n\n");

  return (
    <div className="panes" role="tabpanel" aria-label={platform.name}>
      <div className="pane">
        {v.status === "scheduled" && <p>Goes out {when(v.scheduledAt!, timezone)}. <button className="link" disabled={!!busy} onClick={() => act("un", "unschedule")}>Take it off the schedule</button></p>}
        {rewriting && <p role="status">Writing a new version…</p>}
        {v.status === "publishing" && <p role="status">Publishing now…</p>}
        {v.status === "published" && <p>Published {when(v.publishedAt!, timezone)}. {v.url && <a className="link" href={v.url} target="_blank" rel="noreferrer">See it on {platform.name}</a>}</p>}
        {needsPerson(v.status) && v.error?.code !== "uncertain" && v.status === "failed" && <div className="issues"><p className="alert" role="alert">{v.error?.message}</p><div><button className="btn small" disabled={!!busy} onClick={() => act("retry", "retry")}>{busy === "retry" ? "Trying…" : "Publish again"}</button></div></div>}
        {v.status === "failed" && v.error?.code === "uncertain" && (
          <div className="issues"><p className="alert" role="alert">{v.error.message}</p><p className="muted">Look at {platform.name} first, so it doesn&apos;t go out twice.</p>
            <div className="actions"><button className="btn small" disabled={!!busy} onClick={() => act("live", "published")}>It&apos;s there</button><button className="btn small" disabled={!!busy} onClick={() => act("again", "retry", { notLive: true })}>It isn&apos;t there, publish again</button></div></div>
        )}
        {v.status === "needs_action" && (
          <div className="issues"><p>{platform.name} doesn&apos;t let apps publish. Copy the finished post, publish it there, then come back.</p>
            <div className="actions"><CopyButton text={finished}>Copy post</CopyButton>{v.composeUrl && <a className="btn small" href={v.composeUrl} target="_blank" rel="noreferrer">Open {platform.name}</a>}</div>
            <form className="inline" onSubmit={(e) => { e.preventDefault(); act("done", "published", link ? { url: link } : {}); }}><input aria-label="Link to the published post" type="url" pattern="https://.*" title="A link starting with https://" value={link} placeholder="Link to it (optional)" onChange={(e) => setLink(e.target.value)} /><button className="btn primary" disabled={!!busy}>I published it</button></form></div>
        )}

        {(platform.formats.length > 1 || accounts.length > 1) && (
          <div className="pair">
            {platform.formats.length > 1 && <div className="field"><label htmlFor="format">Format</label><select id="format" disabled={locked} value={formatId} onChange={(e) => pickFormat(e.target.value)}>{platform.formats.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></div>}
            {accounts.length > 1 && <div className="field"><label htmlFor="account">Account</label><select id="account" disabled={locked} value={accountId} onChange={(e) => { setAccountId(e.target.value); change({ accountId: e.target.value }); }}>{!accountId && <option value="">Choose…</option>}{accounts.map((a) => <option key={a.id} value={a.id}>{a.handle}</option>)}</select></div>}
          </div>
        )}
        <SettingsForm platform={platform} values={settings} accountId={accountId || null} disabled={locked} onChange={(s) => { setSettings(s); change({ settings: s }); }} />

        {(format.needsTitle || content.title) && <div className="field"><label htmlFor="v-title">Title</label><input id="v-title" disabled={locked} maxLength={300} value={content.title} onChange={(e) => write({ title: e.target.value })} /></div>}
        {thread ? (
          <div className="field"><span className="label">Posts in this thread</span>
            {parts.map((p, i) => (
              <div className="part" key={i}>
                <textarea aria-label={`Post ${i + 1}`} disabled={locked} value={p} onFocus={() => setPart(i)} onChange={(e) => setParts(parts.map((x, n) => (n === i ? e.target.value : x)))} />
                <div className="count">{counter(i)}{!locked && parts.length > 2 && <button type="button" className="link" onClick={() => setParts(parts.filter((_, n) => n !== i))}>Remove</button>}</div>
              </div>
            ))}
            {!locked && parts.length < 25 && <div><button type="button" className="btn small" onClick={() => { setParts([...parts, ""]); setPart(parts.length); }}>Add a post</button></div>}
          </div>
        ) : (
          <div className="field"><label htmlFor="v-text">{format.body === "outline" ? "Caption" : "Text"}</label><textarea id="v-text" className={max > 5000 ? "writing" : undefined} disabled={locked} value={content.text} onChange={(e) => write({ text: e.target.value })} /><div className="count">{counter(0)}</div></div>
        )}
        {!locked && <Assist key={thread ? active : "text"} platform={v.platform} text={thread ? (parts[active] ?? "") : content.text} onUse={(t) => (thread ? setParts(parts.map((x, n) => (n === active ? t : x))) : write({ text: t }))} />}
        {format.body === "outline" && (
          <details open={parts.length > 0}><summary style={{ cursor: "pointer", fontWeight: 500 }}>Words for each {format.media.kinds.includes("video") && format.media.max === 1 ? "scene" : "slide"}</summary>
            <p className="muted" style={{ margin: "6px 0 12px" }}>A guide for making the visuals. This isn&apos;t published.</p>
            <textarea aria-label="Slide words, one slide per paragraph" disabled={locked} value={parts.join("\n\n")} onChange={(e) => setParts(e.target.value.split("\n\n"))} />
          </details>
        )}
        <div className="field"><span className="label">Files</span><MediaPicker files={files} disabled={locked} max={Math.max(format.media.max, files.length)} onChange={(f) => { setFiles(f); if (f.map((x) => x.id).join() !== files.map((x) => x.id).join()) change({ mediaIds: f.map((x) => x.id) }); }} /></div>

        {!locked && v.issues.length > 0 && <ul className="issues" aria-label="Checks">{v.issues.map((i, n) => <li key={n}><span className={`meta${i.level === "block" ? " alert" : ""}`}>{i.level === "block" ? "must fix" : "check"}</span><span>{i.message}</span></li>)}</ul>}
        <div className="count" style={{ alignItems: "center" }}>
          {holds ? (Object.keys(held).length ? <button className="btn primary small" disabled={!!busy} onClick={() => run("held", async () => { onSaved(await api<Version>("PATCH", `/versions/${v.id}`, held)); setHeld({}); toast("Saved. It still goes out on schedule."); })}>{busy === "held" ? "Saving…" : "Save changes to the scheduled post"}</button> : <span />)
            : locked ? <span /> : save.state === "failed" ? <button className="link" onClick={() => save.flush().catch((e) => toast(messageOf(e), true))}>Not saved. Try again</button> : <span className="meta" role="status">{SAVE_TEXT[save.state]}</span>}
          {v.status !== "publishing" && <ConfirmButton title={`Remove the ${platform.name} version?`} body={v.status === "published" ? `This removes it and its numbers from WePosted. The post stays up on ${platform.name}.` : "Your other versions and the original stay as they are."} confirm="Remove" action={async () => { await api("DELETE", `/versions/${v.id}`); onDeleted(); }}>Remove version</ConfirmButton>}
        </div>
      </div>
      <div className="pane"><div className="count"><h3>Preview</h3><span className="meta">approximate</span></div>
        <Preview v={{ platform: v.platform, platformName: platform.name, body: format.body, content, files, account: v.account && account ? { ...v.account, ...account } : v.account, folds: max > 500, mediaFirst: format.media.min > 0, article: format.needsTitle && format.body === "single" }} />
      </div>
    </div>
  );
}
