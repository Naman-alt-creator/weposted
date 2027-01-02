"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { api, ApiError, messageOf } from "../api";
import { ConfirmButton, CopyButton, useAction, useToast } from "../feedback";
import { needsPerson, plural, when } from "../format";
import type { Account, PlatformInfo, Version } from "../types";
import { AiRuleNote } from "../ai-rule";
import { Assist } from "./assist";
import { SAVE_TEXT, useAutosave } from "./autosave";
import { MediaPicker, type File_ } from "./media";
import { Composer } from "./composer";
import { Said } from "../approval-links";
import { useBeforeClose } from "../window";
import { SettingsForm } from "./settings-form";

type Patch = { title?: string; text?: string; parts?: string[]; format?: string; mediaIds?: string[]; accountId?: string; settings?: Record<string, unknown> };

/** What is plainly different from the original. Only things that can be counted, never a guess at why. */
function changes(v: Version, original: string, format: { name: string; body: string }) {
  const text = format.body === "thread" ? v.content.parts.join("\n\n") : v.content.text;
  if (text.trim() === original.trim()) return "Same text as your original.";
  const [from, to] = [[...original.trim()].length, [...text.trim()].length];
  const by = from ? Math.round((Math.abs(to - from) / from) * 100) : 0;
  const size = by < 3 ? "about the same length" : to < from ? `${by}% shorter` : `${by}% longer`;
  const said = [format.body === "thread" ? `split into ${plural(v.content.parts.length, "post")}` : "", size, v.firstComment ? "first comment added as a reply" : ""].filter(Boolean).join(", ");
  return `${said[0].toUpperCase()}${said.slice(1)}.${v.edited ? " Includes your own edits." : ""}`;
}

export function VersionPane({ v, original, platform, accounts, timezone, rewriting, again, flushRef, onSaved, onDeleted, onSchedule }: { v: Version; /** Opens the dialog that picks when this version goes out. */ onSchedule: () => void; original: string; platform: PlatformInfo; accounts: Account[]; timezone: string; rewriting: boolean; /** The button that has the agent write it again. */ again?: React.ReactNode; flushRef: RefObject<() => Promise<void>>; onSaved: (v: Version) => void; onDeleted: () => void }) {
  const [content, setContent] = useState(v.content);
  const [formatId, setFormatId] = useState(v.format);
  const [files, setFiles] = useState<File_[]>(v.media);
  const [settings, setSettings] = useState(v.settings);
  const [accountId, setAccountId] = useState(v.account?.id ?? "");
  const [part, setPart] = useState(0);
  const [held, setHeld] = useState<Patch>({});
  const [link, setLink] = useState("");
  const [editing, setEditing] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const { busy, run } = useAction();
  const toast = useToast();
  const save = useAutosave<Patch>(async (patch) => onSaved(await api<Version>("PATCH", `/versions/${v.id}`, patch)));

  useEffect(() => { flushRef.current = save.flush; return () => { flushRef.current = async () => {}; }; }, [flushRef, save.flush]);

  useBeforeClose(async () => { if (Object.keys(held).length) throw new ApiError(`You changed the approved ${platform.name} post but didn't save it. It still goes out as it was.`, "unsaved"); });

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
  const counter = (i: number) => { const l = v.lengths[i]; return l && <span className={`meta num${l.length > l.max ? " alert" : ""}`}>{l.length.toLocaleString("en-US")} / {l.max.toLocaleString("en-US")}</span>; };
  const thread = format.body === "thread";
  const active = Math.min(part, Math.max(parts.length - 1, 0));
  const account = accounts.find((a) => a.id === accountId);
  const finished = [content.title, thread ? parts.join("\n\n") : content.text].filter(Boolean).join("\n\n");

  // What stops it from going out is said above the preview, so nobody has to scroll to find it.
  const issues = (level: "block" | "warn") => { const list = locked ? [] : v.issues.filter((i) => (i.level === "block") === (level === "block")); return list.length > 0 && <ul className="issues" aria-label={level === "block" ? "To fix first" : "Checks"}>{list.map((i, n) => <li key={n} className={level === "block" ? "err" : "warn"}>{level === "block" ? "Fix first: " : "Check: "}{i.message}</li>)}</ul>; };
  // Clicking the words in the composer opens the editor with the cursor in the text.
  const open = () => { if (window.getSelection()?.toString()) return; setEditing(true); requestAnimationFrame(() => { const t = form.current?.querySelector("textarea"); t?.focus(); t?.setSelectionRange(t.value.length, t.value.length); }); };
  const counts = v.lengths;
  const total = thread ? plural(parts.length, "post") : counts[0] ? `${counts[0].length.toLocaleString("en-US")} / ${counts[0].max.toLocaleString("en-US")}` : "";
  return (
    <div className="section" style={{ gap: 16 }} role="tabpanel" aria-label={platform.name}>
        {v.status === "scheduled" && <p>Goes out {when(v.scheduledAt!, timezone)}. <button className="link" disabled={!!busy} onClick={() => act("un", "unschedule")}>Move it back to drafts</button></p>}
        {rewriting && <p role="status">Writing a new version…</p>}
        {v.status === "publishing" && <p role="status">Publishing now…</p>}
        {v.status === "published" && <p>Published {when(v.publishedAt!, timezone)}. {v.url && <a className="link" href={v.url} target="_blank" rel="noreferrer">See it on {platform.name}</a>}</p>}
        {needsPerson(v.status) && v.error?.code !== "uncertain" && v.status === "failed" && <div className="banner failed"><p role="alert">{v.error?.message}</p><div><button className="btn small" disabled={!!busy} onClick={() => act("retry", "retry")}>{busy === "retry" ? "Trying…" : "Try again"}</button></div></div>}
        {v.status === "failed" && v.error?.code === "uncertain" && (
          <div className="banner failed"><p role="alert">{v.error.message}</p><p className="muted">Look at {platform.name} first, so it doesn&apos;t go out twice.</p>
            <div className="actions"><button className="btn small" disabled={!!busy} onClick={() => act("live", "published")}>It&apos;s there</button><button className="btn small" disabled={!!busy} onClick={() => act("again", "retry", { notLive: true })}>It isn&apos;t there, try again</button></div></div>
        )}
        {v.status === "needs_action" && (
          <div className="note"><p>{platform.name} doesn&apos;t let apps publish. Copy the finished post, publish it there, then come back.</p>
            <div className="actions"><CopyButton text={finished}>Copy post</CopyButton>{v.composeUrl && <a className="btn small" href={v.composeUrl} target="_blank" rel="noreferrer">Open {platform.name}</a>}</div>
            <form className="inline" onSubmit={(e) => { e.preventDefault(); act("done", "published", link ? { url: link } : {}); }}><input aria-label="Link to the published post" type="url" pattern="https://.*" title="A link starting with https://" value={link} placeholder="Link to it (optional)" onChange={(e) => setLink(e.target.value)} /><button className="btn primary" disabled={!!busy}>I published it</button></form></div>
        )}

        {issues("block")}
        {platform.aiRule && !locked && <AiRuleNote rule={platform.aiRule}>{content.text.includes(platform.aiRule.line) ? "The text has a line that says AI helped. You can change its words." : `If AI helped with this one, make sure the text says so, for example: “${platform.aiRule.line}”`}</AiRuleNote>}
        <Composer v={{ platform: v.platform, platformName: platform.name, format: format.id, settings, body: format.body, content, files, comment: v.firstComment, account: v.account && account ? { ...v.account, ...account } : v.account, titled: format.needsTitle || format.body === "outline" || format.media.min > 0 }}
          length={thread ? undefined : counts[0]} onEdit={locked ? undefined : open} onPost={!locked && (v.status === "draft" || holds) ? onSchedule : undefined} />
        <p className="between meta"><span>{platform.formats.length > 1 ? format.name : ""}</span><span className="num">{total}</span></p>
        <Said v={v} />
        {issues("warn")}
        {!editing && <p className="meta">{changes({ ...v, content }, original, format)}</p>}
        {editing && <div className="card" ref={form} style={{ padding: 16 }}>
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
                <div className="between">{counter(i)}{!locked && parts.length > 2 && <button type="button" className="link quiet" onClick={() => setParts(parts.filter((_, n) => n !== i))}>Remove</button>}</div>
              </div>
            ))}
            {!locked && parts.length < 25 && <div><button type="button" className="btn small" onClick={() => { setParts([...parts, ""]); setPart(parts.length); }}>Add a post</button></div>}
          </div>
        ) : (
          <div className="field"><label htmlFor="v-text">{format.body === "outline" ? "Caption" : "Text"}</label><textarea id="v-text" disabled={locked} value={content.text} onChange={(e) => write({ text: e.target.value })} /><div className="between">{counter(0)}</div></div>
        )}
        {!locked && <div className="sheet"><Assist key={thread ? active : "text"} platform={v.platform} text={thread ? (parts[active] ?? "") : content.text} onUse={(t) => (thread ? setParts(parts.map((x, n) => (n === active ? t : x))) : write({ text: t }))} /></div>}
        {format.body === "outline" && (
          <details open={parts.length > 0}><summary style={{ cursor: "pointer", fontWeight: 500 }}>Words for each {format.media.kinds.includes("video") && format.media.max === 1 ? "scene" : "slide"}</summary>
            <p className="muted" style={{ margin: "8px 0 12px" }}>A guide for making the visuals. This isn&apos;t published.</p>
            <textarea aria-label="Slide words, one slide per paragraph" disabled={locked} value={parts.join("\n\n")} onChange={(e) => setParts(e.target.value.split("\n\n"))} />
          </details>
        )}
        <div className="field"><span className="label">Files</span><MediaPicker files={files} text={[content.text, ...content.parts].join("\n").trim() || original} shape={platform.pictures} disabled={locked} max={Math.max(format.media.max, files.length)} onChange={(f) => { setFiles(f); if (f.map((x) => x.id).join() !== files.map((x) => x.id).join()) change({ mediaIds: f.map((x) => x.id) }); }} /></div>

        </div>}
        <div className="between">
          {holds ? (!Object.keys(held).length ? <button type="button" className="btn small" onClick={() => setEditing(!editing)}>{editing ? "Done" : "Edit"}</button> : <button className="btn primary small" disabled={!!busy} onClick={() => run("held", async () => { onSaved(await api<Version>("PATCH", `/versions/${v.id}`, held)); setHeld({}); toast("Saved. It still goes out at its time."); })}>{busy === "held" ? "Saving…" : "Save changes to the approved post"}</button>)
            : locked ? <span /> : save.state === "failed" ? <button className="link err" onClick={() => save.flush().catch((e) => toast(messageOf(e), true))}>Not saved. Try again</button> : save.state !== "saved" && editing ? <span className="meta" role="status">{SAVE_TEXT[save.state]}</span> : <span className="actions"><button type="button" className="btn small" onClick={() => setEditing(!editing)}>{editing ? "Done" : "Edit"}</button>{!editing && again}{!editing && format.body === "single" && content.text !== original && <button type="button" className="btn small ghost" onClick={() => write({ text: original })}>Use my original</button>}</span>}
          {v.status !== "publishing" && <ConfirmButton className="link quiet meta" title={`Remove the ${platform.name} version?`} body={v.status === "published" ? `This removes it and its numbers from WePosted. The post stays up on ${platform.name}.` : "Your other versions and the original stay as they are."} confirm="Remove" action={async () => { await api("DELETE", `/versions/${v.id}`); onDeleted(); }}>Remove</ConfirmButton>}
        </div>
    </div>
  );
}
