"use client";
import { useState } from "react";
import { api } from "./api";
import { useAction, useToast } from "./feedback";
import { plural } from "./format";
import type { Lesson } from "./types";

/** What someone's edits taught WePosted. They can reword or remove any of it. */
export function Lessons({ lessons }: { lessons: Lesson[] }) {
  const [list, setList] = useState(lessons);
  const [editing, setEditing] = useState<string | null>(null);
  const [rule, setRule] = useState("");
  const { busy, run } = useAction();
  const toast = useToast();
  return (
    <section className="section" id="learned"><div><h3>Learned from your edits</h3><p className="meta">New drafts follow these. Remove what isn&apos;t right and it won&apos;t be learned again.</p></div>
      {list.length ? <ul className="rows">{list.map((l) => (
        <li key={l.id} className="row">{editing === l.id
          ? <form className="inline grow" onSubmit={(e) => { e.preventDefault(); run("save", async () => { const saved = await api<Lesson>("PATCH", `/lessons/${l.id}`, { rule }); setList(list.map((x) => (x.id === l.id ? saved : x))); setEditing(null); }); }}>
            <input autoFocus aria-label="Preference" minLength={3} maxLength={200} value={rule} onChange={(e) => setRule(e.target.value)} /><button type="button" className="btn small" onClick={() => setEditing(null)}>Cancel</button><button className="btn primary small" disabled={!!busy || rule.trim().length < 3}>{busy === "save" ? "Saving…" : "Save"}</button></form>
          : <><span className="grow">{l.rule}<br /><span className="meta">Seen in {plural(l.edits, "edit")}</span></span>
            <button type="button" className="link quiet" aria-label={`Edit: ${l.rule}`} onClick={() => { setRule(l.rule); setEditing(l.id); }}>Edit</button>
            <button type="button" className="link quiet" aria-label={`Remove: ${l.rule}`} disabled={!!busy} onClick={() => run("remove", async () => { await api("DELETE", `/lessons/${l.id}`); setList(list.filter((x) => x.id !== l.id)); toast("Removed. New drafts won't follow it."); })}>Remove</button></>}</li>
      ))}</ul> : <p className="muted">Nothing yet. Once you&apos;ve changed and approved three posts, WePosted looks for what your changes have in common.</p>}
    </section>
  );
}
