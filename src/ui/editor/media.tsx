"use client";
import { useEffect, useRef, useState } from "react";
import { api, uploadFile } from "../api";
import { Dialog, useAction } from "../feedback";
import { Icon } from "../icons";
import { Menu } from "../menu";
import type { Media } from "../types";

export type File_ = Pick<Media, "id" | "kind" | "url" | "alt">;
export const Thumb = ({ m }: { m: File_ }) => (m.kind === "image" ? <img src={m.url} alt={m.alt} loading="lazy" /> : m.kind === "video" ? <video src={m.url} muted preload="metadata" aria-label={m.alt || "Video"} /> : <span className="meta">PDF</span>);

/** Attach, order, describe and remove files. Order matters: it is the order of a carousel. */
export function MediaPicker({ files, onChange, disabled, max = 20, bar }: { files: File_[]; onChange: (files: File_[]) => void; disabled?: boolean; max?: number; /** Puts the button in a toolbar under the files. */ bar?: (add: React.ReactNode) => React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [library, setLibrary] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [over, setOver] = useState(false);
  const { busy, run } = useAction();
  const latest = useRef(files);
  useEffect(() => { latest.current = files; });
  const current = files.find((f) => f.id === open);
  const at = files.findIndex((f) => f.id === open);

  const upload = (list: File[]) => list.length && !disabled && run("upload", async () => {
    for (const file of list.slice(0, max - latest.current.length)) {
      const next = [...latest.current, await uploadFile<Media>(file)];
      latest.current = next;
      onChange(next);
    }
  });
  const move = (by: number) => { const next = [...files]; const [f] = next.splice(at, 1); next.splice(at + by, 0, f); onChange(next); };

  const add = !disabled && files.length < max && <>
    <input ref={input} type="file" hidden multiple accept="image/*,video/mp4,video/quicktime,application/pdf" onChange={(e) => { upload([...(e.target.files ?? [])]); e.target.value = ""; }} />
    <Menu className={`btn small${bar ? " ghost" : ""}`} disabled={!!busy} label={busy ? "Uploading…" : <><Icon name="plus" size={14} />Media</>}>
      <button type="button" className="opt" onClick={() => input.current?.click()}>Upload files</button>
      <button type="button" className="opt" onClick={() => setLibrary(true)}>Choose from your media</button>
      <button type="button" className="opt" onClick={() => setDrawing(true)}>Draw a picture</button>
    </Menu>
  </>;
  return (
    <div className={over ? "drop" : undefined}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); upload([...e.dataTransfer.files]); }}>
      {(!bar || files.length > 0) && <div className="thumbs">
        {files.map((m, i) => <button key={m.id} type="button" className="thumb" disabled={disabled} aria-label={`File ${i + 1}: ${m.alt || "no description yet"}. Edit`} onClick={() => setOpen(m.id)}><Thumb m={m} /></button>)}
        {!bar && add && <div className="actions">{add}</div>}
      </div>}
      {bar?.(add)}
      {current && <Details key={current.id} file={current} first={at === 0} last={at === files.length - 1} onMove={move} onClose={() => setOpen(null)}
        onAlt={(alt) => onChange(files.map((f) => (f.id === current.id ? { ...f, alt } : f)))} onRemove={() => { setOpen(null); onChange(files.filter((f) => f.id !== current.id)); }} />}
      {drawing && <Draw onClose={() => setDrawing(false)} onDrawn={(m) => { onChange([...latest.current, m]); setDrawing(false); }} />}
      {library && <Library taken={files.map((f) => f.id)} room={max - files.length} onClose={() => setLibrary(false)} onPick={(m) => { onChange([...files, ...m]); setLibrary(false); }} />}
    </div>
  );
}

function Details({ file, first, last, onMove, onClose, onAlt, onRemove }: { file: File_; first: boolean; last: boolean; onMove: (by: number) => void; onClose: () => void; onAlt: (alt: string) => void; onRemove: () => void }) {
  const [alt, setAlt] = useState(file.alt);
  const { busy, run } = useAction();
  return (
    <Dialog title="File" onClose={onClose}>
      <div style={{ maxHeight: 260, overflow: "hidden", display: "grid", placeItems: "center", background: "var(--nav-active)", borderRadius: 14 }}>{file.kind === "image" ? <img src={file.url} alt="" style={{ maxHeight: 260 }} /> : file.kind === "video" ? <video src={file.url} controls style={{ maxHeight: 260 }} /> : <p style={{ padding: 24 }}><a className="link" href={file.url} target="_blank">Open the PDF</a></p>}</div>
      <div className="field"><label htmlFor="alt">Description</label><textarea id="alt" maxLength={1000} value={alt} onChange={(e) => setAlt(e.target.value)} /><span className="help">Read aloud to people who can&apos;t see it, on platforms that support this.</span></div>
      <div className="actions"><button type="button" className="btn small" disabled={first} onClick={() => onMove(-1)}>Move earlier</button><button type="button" className="btn small" disabled={last} onClick={() => onMove(1)}>Move later</button><button type="button" className="btn ghost small" onClick={onRemove}>Remove from this post</button></div>
      <div className="foot"><button type="button" className="btn primary" disabled={!!busy} onClick={() => run("alt", async () => { if (alt !== file.alt) { await api("PATCH", `/media/${file.id}`, { alt }); onAlt(alt); } onClose(); })}>{busy ? "Saving…" : "Done"}</button></div>
    </Dialog>
  );
}

function Library({ taken, room, onPick, onClose }: { taken: string[]; room: number; onPick: (m: Media[]) => void; onClose: () => void }) {
  const [files, setFiles] = useState<Media[] | null>(null);
  const [picked, setPicked] = useState<Media[]>([]);
  const { run } = useAction();
  useEffect(() => { run("load", async () => setFiles(await api<Media[]>("GET", "/media?limit=100"))).then(() => setFiles((f) => f ?? [])); }, [run]);
  const free = files?.filter((f) => !taken.includes(f.id));
  return (
    <Dialog title="Your files" large onClose={onClose}>
      {!free ? <p className="muted">Loading…</p> : !free.length ? <p className="muted">{files!.length ? "Everything you've uploaded is already on this post." : "Files you upload are kept here to use again."}</p> : (
        <div className="thumbs">{free.map((m) => { const on = picked.includes(m); return <button key={m.id} type="button" className="thumb" aria-pressed={on} aria-label={m.alt || m.name} title={m.name} disabled={!on && picked.length >= room} onClick={() => setPicked(on ? picked.filter((x) => x !== m) : [...picked, m])}><Thumb m={m} /></button>; })}</div>
      )}
      <div className="foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" disabled={!picked.length} onClick={() => onPick(picked)}><Icon name="plus" size={14} />Add {picked.length || ""}</button></div>
    </Dialog>
  );
}

const SHAPES = [["square", "Square"], ["wide", "Wide"], ["tall", "Tall"]] as const;
function Draw({ onDrawn, onClose }: { onDrawn: (m: Media) => void; onClose: () => void }) {
  const [about, setAbout] = useState("");
  const [shape, setShape] = useState<(typeof SHAPES)[number][0]>("square");
  const { busy, run } = useAction();
  return (
    <Dialog title="Draw a picture" onClose={onClose}>
      <form className="section" onSubmit={(e) => { e.preventDefault(); run("draw", async () => onDrawn(await api<Media>("POST", "/media/draw", { about, shape }))); }}>
        <div className="field"><label htmlFor="draw">What it should show</label><textarea id="draw" autoFocus required minLength={3} maxLength={500} value={about} onChange={(e) => setAbout(e.target.value)} /><span className="help">AI draws it, without words in it. It uses 1 AI draft.</span></div>
        <div className="seg" role="group" aria-label="Shape">{SHAPES.map(([id, name]) => <button key={id} type="button" aria-pressed={shape === id} onClick={() => setShape(id)}>{name}</button>)}</div>
        <div className="foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!!busy || about.trim().length < 3}>{busy ? "Drawing… up to a minute" : "Draw it"}</button></div>
      </form>
    </Dialog>
  );
}
