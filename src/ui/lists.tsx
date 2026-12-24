"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";
import { Dialog, useAction, useToast } from "./feedback";
import type { Workspace } from "./types";
import { Words } from "./words";

export function Pillars({ pillars }: { pillars: string[] }) {
  const [list, setList] = useState(pillars);
  const { run } = useAction();
  const router = useRouter();
  return <Words id="pillars" label="Your pillars" placeholder="Building in public" help="Press Enter to add one. Removing a pillar leaves posts that use it as they are." value={list} onChange={(next) => { const old = list; setList(next); run("save", async () => { try { await api("PATCH", "/workspace", { pillars: next }); router.refresh(); } catch (e) { setList(old); throw e; } }); }} />;
}

type Signature = Workspace["signatures"][number];
export function Signatures({ signatures }: { signatures: Signature[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const [v, setV] = useState<Signature>({ name: "", text: "" });
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const save = (next: Signature[], done: string) => run("save", async () => { await api("PATCH", "/workspace", { signatures: next }); setOpen(null); toast(done); router.refresh(); });
  const edit = (i: number) => { setV(signatures[i] ?? { name: "", text: "" }); setOpen(i); };
  const taken = signatures.some((s, i) => i !== open && s.name === v.name.trim());
  return (
    <>
      {signatures.length ? <ul className="rows">{signatures.map((s, i) => <li className="row" key={s.name}><span className="grow"><b style={{ fontWeight: 500 }}>{s.name}</b><br /><span className="muted prose">{s.text}</span></span><button type="button" className="btn small" onClick={() => edit(i)}>Edit</button><button type="button" className="btn ghost small" disabled={!!busy} onClick={() => save(signatures.filter((x) => x !== s), "Removed.")}>Remove</button></li>)}</ul>
        : <div className="empty"><b>No signatures yet</b><p>A closing line you add with one click, such as your name and what you&apos;re building.</p></div>}
      <div><button type="button" className="btn primary" disabled={signatures.length >= 20} onClick={() => edit(signatures.length)}>New signature</button></div>
      {open !== null && (
        <Dialog title={signatures[open] ? "Edit signature" : "New signature"} onClose={() => setOpen(null)}>
          <form className="section" style={{ gap: 20 }} onSubmit={(e) => { e.preventDefault(); const one = { name: v.name.trim(), text: v.text.trim() }; save(signatures[open] ? signatures.map((s, i) => (i === open ? one : s)) : [...signatures, one], "Saved."); }}>
            <div className="field"><label htmlFor="g-name">Name</label><input id="g-name" autoFocus maxLength={60} value={v.name} placeholder="Personal" onChange={(e) => setV({ ...v, name: e.target.value })} />{taken && <span className="help err">You already have one with this name.</span>}</div>
            <div className="field"><label htmlFor="g-text">Text</label><textarea id="g-text" maxLength={500} value={v.text} onChange={(e) => setV({ ...v, text: e.target.value })} /></div>
            <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button className="btn primary" disabled={!!busy || taken || !v.name.trim() || !v.text.trim()}>{busy ? "Saving…" : "Save"}</button></div>
          </form>
        </Dialog>
      )}
    </>
  );
}
