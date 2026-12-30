"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { api, uploadFile } from "./api";
import { Dialog, useAction, useToast } from "./feedback";
import { date, nameOf } from "./format";
import { Head } from "./head";
import { Icon } from "./icons";
import { Menu } from "./menu";
import { MakePicture } from "./editor/picture";
import type { Media, MediaDetails, MediaSummary } from "./types";

const size = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : bytes < 1e9 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);
const length = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const facts = (m: Media) => [m.durationMs ? length(m.durationMs / 1000) : "", m.width ? `${m.width}×${m.height}` : m.kind === "document" ? "PDF" : ""].filter(Boolean).join(" · ");

export function MediaLibrary({ files, summary, kind, folder, search, openId, timezone }: { files: Media[]; summary: MediaSummary; kind?: string; folder?: string; search?: string; openId?: string; timezone: string }) {
  const [open, setOpen] = useState(openId ?? null);
  const [folders, setFolders] = useState<string[]>([]); // made here, still empty
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [making, setMaking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { busy, run } = useAction();
  const router = useRouter();
  const all = summary.images + summary.videos + summary.documents;
  const known = [...new Set([...summary.folders.map((f) => f.name), ...folders])];
  const at = (o: Record<string, string>) => `/media?${new URLSearchParams(o)}`;
  const upload = (list: File[]) => list.length && run("upload", async () => {
    for (const file of list) { const m = await uploadFile<Media>(file); if (folder) await api("PATCH", `/media/${m.id}`, { folder }); }
    router.refresh();
  });
  const item = (href: string, text: string, count: number, on: boolean) => <Link key={text} className="item" href={href} aria-current={on ? "page" : undefined}>{text}<span className="meta num">{count}</span></Link>;
  return (
    <>
      <Head title="Media">
        <form action="/media" role="search"><input name="search" type="search" aria-label="Search files" placeholder="Search files" defaultValue={search} /></form>
        <input ref={input} type="file" hidden multiple accept="image/*,video/mp4,video/quicktime,application/pdf" onChange={(e) => { upload([...(e.target.files ?? [])]); e.target.value = ""; }} />
        <button type="button" className="btn" onClick={() => setMaking(true)}>Make a picture</button>
        <button type="button" className="btn primary" disabled={!!busy} onClick={() => input.current?.click()}>{busy === "upload" ? "Uploading…" : "Upload"}</button>
      </Head>
      <div className="page" onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); upload([...e.dataTransfer.files]); } }}>
        <div className={`media-page${open ? " open" : ""}`}>
          <nav className="folders" aria-label="Files">
            {item("/media", "All", all, !kind && !folder && !search)}{item(at({ kind: "image" }), "Images", summary.images, kind === "image")}{item(at({ kind: "video" }), "Videos", summary.videos, kind === "video")}
            {summary.documents > 0 && item(at({ kind: "document" }), "PDFs", summary.documents, kind === "document")}
            {known.length > 0 && <span className="label">Folders</span>}
            {known.map((f) => item(at({ folder: f }), f, summary.folders.find((x) => x.name === f)?.files ?? 0, folder === f))}
            {naming ? <form className="inline" onSubmit={(e) => { e.preventDefault(); const f = name.trim(); if (f) setFolders([...folders, f]); setNaming(false); setName(""); }}><input autoFocus aria-label="Folder name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { if (!name.trim()) setNaming(false); }} /></form>
              : <button type="button" className="item muted" onClick={() => setNaming(true)}>+ New folder</button>}
            {summary.bytes > 0 && <p className="meta">{size(summary.bytes)} used</p>}
          </nav>
          {files.length ? (
            <div className="shelf">{files.map((m) => (
              <button key={m.id} type="button" className="tile" aria-pressed={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
                <span className="shot">{m.kind === "image" ? <img src={m.url} alt={m.alt} loading="lazy" /> : m.kind === "video" ? <video src={m.url} muted preload="metadata" /> : "PDF"}</span>
                <span><span className="clip" style={{ display: "block", fontSize: "var(--t-small)" }}>{m.name}</span><span className="meta">{m.kind === "video" ? "Video · " : ""}{facts(m)}</span></span>
              </button>
            ))}</div>
          ) : <div className="empty"><b>{search ? "No files match" : folder ? "This folder is empty" : "No files yet"}</b><p>{search ? "Try another word." : "Drop images, videos or PDFs here, or use Upload. They stay here to use again."}</p></div>}
          {making && <MakePicture use="Done" onClose={() => { setMaking(false); router.refresh(); }} onUse={() => { setMaking(false); router.refresh(); }} />}
          {open && <Details key={open} id={open} folders={known} timezone={timezone} onClose={() => setOpen(null)} onOpen={setOpen} />}
        </div>
      </div>
    </>
  );
}

function Details({ id, folders, timezone, onClose, onOpen }: { id: string; folders: string[]; timezone: string; onClose: () => void; onOpen: (id: string) => void }) {
  const [m, setM] = useState<MediaDetails | null>(null);
  const [alt, setAlt] = useState("");
  const [cropping, setCropping] = useState(false);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  useEffect(() => { run("load", async () => { const d = await api<MediaDetails>("GET", `/media/${id}/details`); setM(d); setAlt(d.alt); }); }, [id, run]);
  if (!m) return <aside className="card" aria-busy>{busy ? <p className="muted">Loading…</p> : <p className="muted">This file didn&apos;t load.</p>}</aside>;
  const good = m.fits.filter((f) => f.fits);
  return (
    <aside className="card" aria-label={m.name}>
      <div className="between" style={{ flexWrap: "nowrap" }}><h2 className="clip">{m.name}</h2><button type="button" className="btn icon ghost small" aria-label="Close" onClick={onClose}><Icon name="close" size={16} /></button></div>
      <div className="look">{m.kind === "image" ? <img src={m.url} alt={m.alt} /> : m.kind === "video" ? <video src={m.url} controls preload="metadata" /> : <a className="link" href={m.url} target="_blank">Open the PDF</a>}</div>
      <p className="meta">{[facts(m), size(m.bytes), `added ${date(m.createdAt, timezone)}`].filter(Boolean).join(" · ")}</p>
      <div className="section" style={{ gap: 4, fontSize: "var(--t-small)" }}><h3>Fits</h3>
        {good.length > 0 && <p><span className="ok">✓</span> {good.map((f) => f.name).join(", ")}</p>}
        {m.fits.filter((f) => !f.fits).map((f) => <p key={f.platform}><span className="err">✕</span> {f.name}: <span className="muted">{f.reason}</span></p>)}</div>
      <div className="section" style={{ gap: 4, fontSize: "var(--t-small)" }}><h3>Used in</h3>{m.usedIn.length ? m.usedIn.map((p) => <Link key={p.id} className="link clip" href={`/compose/${p.id}`}>{nameOf(p)}</Link>) : <p className="muted">No posts yet</p>}</div>
      <div className="field"><label htmlFor="m-alt">Description</label><textarea id="m-alt" style={{ minHeight: 64 }} maxLength={1000} value={alt} onChange={(e) => setAlt(e.target.value)} onBlur={() => { if (alt !== m.alt) run("alt", async () => { await api("PATCH", `/media/${m.id}`, { alt }); setM({ ...m, alt }); toast("Saved."); }); }} /><span className="help">Read aloud to people who can&apos;t see it.</span></div>
      <div className="actions">
        <Link className="btn primary" href={`/compose?media=${m.id}`}>Use in post</Link>
        {m.kind === "image" && m.mime !== "image/gif" && <button type="button" className="btn" onClick={() => setCropping(true)}>Crop</button>}
        {folders.length > 0 && <Menu align="end" label={<>{m.folder || "Folder"}<Icon name="down" size={14} /></>}>{["", ...folders].map((f) => <button key={f} type="button" className="opt" aria-current={f === m.folder || undefined} onClick={() => run("folder", async () => { await api("PATCH", `/media/${m.id}`, { folder: f }); setM({ ...m, folder: f }); router.refresh(); })}>{f || "No folder"}</button>)}</Menu>}
      </div>
      {cropping && <Crop m={m} onClose={() => setCropping(false)} onDone={(made) => { setCropping(false); toast("Saved as a new file."); onOpen(made.id); router.refresh(); }} />}
    </aside>
  );
}

const SHAPES = [["1:1", 1], ["4:5", 4 / 5], ["9:16", 9 / 16], ["16:9", 16 / 9], ["1.91:1", 1.91]] as const;
/** Choose a shape, then slide the frame along the picture. Arrow keys work too. */
function Crop({ m, onClose, onDone }: { m: MediaDetails; onClose: () => void; onDone: (m: Media) => void }) {
  const [shape, setShape] = useState<number>(SHAPES[1][1]);
  const [spot, setSpot] = useState({ x: .5, y: .5 }); // the frame's place in the room it has
  const box = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number; spot: typeof spot } | null>(null);
  const [real, setReal] = useState((m.width ?? 1) / (m.height ?? 1));
  const { busy, run } = useAction();
  const width = Math.min(1, shape / real);
  const height = Math.min(1, real / shape);
  const [x, y] = [spot.x * (1 - width), spot.y * (1 - height)];
  const to = (nx: number, ny: number) => setSpot({ x: Math.min(1, Math.max(0, nx)), y: Math.min(1, Math.max(0, ny)) });
  const move = (e: PointerEvent) => {
    if (!from.current || !box.current) return;
    const r = box.current.getBoundingClientRect();
    to(from.current.spot.x + (width < 1 ? (e.clientX - from.current.x) / r.width / (1 - width) : 0), from.current.spot.y + (height < 1 ? (e.clientY - from.current.y) / r.height / (1 - height) : 0));
  };
  return (
    <Dialog title="Crop" large onClose={onClose}>
      <div className="seg" role="group" aria-label="Shape" style={{ justifySelf: "start" }}>{SHAPES.map(([label, value]) => <button key={label} type="button" aria-pressed={value === shape} onClick={() => setShape(value)}>{label}</button>)}</div>
      <div className="crop" ref={box} style={{ justifySelf: "center", width: `min(100%, ${Math.round(real * 420)}px)` }}>
        <img src={m.url} alt="" draggable={false} style={{ width: "100%" }} onLoad={(e) => setReal(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
        <i role="slider" tabIndex={0} aria-label="Part to keep" aria-orientation={width < 1 ? "horizontal" : "vertical"} aria-valuenow={Math.round((width < 1 ? spot.x : spot.y) * 100)} aria-valuetext={`${Math.round((width < 1 ? spot.x : spot.y) * 100)}% from the ${width < 1 ? "left" : "top"}`} style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY, spot }; }} onPointerMove={move} onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }}
          onKeyDown={(e) => { const d = { ArrowLeft: [-.05, 0], ArrowRight: [.05, 0], ArrowUp: [0, -.05], ArrowDown: [0, .05] }[e.key]; if (d) { e.preventDefault(); to(spot.x + d[0], spot.y + d[1]); } }} />
      </div>
      <p className="muted">Drag the frame to choose what stays. Your original file is kept.</p>
      <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button type="button" className="btn primary" disabled={!!busy} onClick={() => run("crop", async () => onDone(await api<Media>("POST", `/media/${m.id}/crop`, { x, y, width, height })))}>{busy ? "Saving…" : "Save as new file"}</button></div>
    </Dialog>
  );
}
