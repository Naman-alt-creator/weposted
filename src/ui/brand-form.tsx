"use client";
import { useState } from "react";
import { api, messageOf } from "./api";
import { TONES } from "./editor/assist";
import { useAutosave } from "./editor/autosave";
import { Dialog, useAction, useToast } from "./feedback";
import { Glyph, Icon } from "./icons";
import type { Brand, PlatformInfo } from "./types";
import { Words } from "./words";

/** How the AI writes. Every change saves by itself. */
export function BrandForm({ brand, platforms, workspace, learned }: { brand: Brand; platforms: PlatformInfo[]; workspace: string; learned?: React.ReactNode }) {
  const [v, setV] = useState({ ...brand, website: brand.website ?? "" });
  const [editing, setEditing] = useState<string | null>(null);
  const ruled = platforms.filter((p) => p.connected || v.channelRules[p.id]);
  const [testing, setTesting] = useState(false);
  const [idea, setIdea] = useState("");
  const [sample, setSample] = useState("");
  const { busy, run } = useAction();
  const toast = useToast();
  const save = useAutosave<Partial<Omit<Brand, "website">> & { website?: string | null }>(async (patch) => {
    await api("PATCH", "/brand", { ...patch, ...("samples" in patch ? { samples: patch.samples!.map((s) => s.trim()).filter(Boolean) } : {}), ...("website" in patch ? { website: patch.website?.trim() || null } : {}) });
  });
  const set = (patch: Partial<typeof v>) => { setV((x) => ({ ...x, ...patch })); save.change(patch); };
  const learn = () => run("learn", async () => {
    const r = await api<{ website: string; about: string; audience: string; tone: string }>("POST", "/brand/learn", { website: v.website });
    const found = Object.fromEntries((["about", "audience", "tone"] as const).filter((k) => r[k]).map((k) => [k, r[k]]));
    set({ website: r.website, ...found });
    toast(Object.keys(found).length ? "Filled in from your website. Check that it's right." : "That page didn't say enough. Describe your voice below.");
  });
  const area = (key: "about" | "audience" | "tone", label: string, placeholder: string, max: number) => (
    <div className="field"><label htmlFor={key}>{label}</label><textarea id={key} rows={3} maxLength={max} placeholder={placeholder} value={v[key]} onChange={(e) => set({ [key]: e.target.value })} /></div>
  );
  return (
    <>
      <div className="between"><div><h2 className="big">Brand voice</h2><p className="muted">WePosted follows this every time it drafts or adapts a post for {workspace}.</p></div>
        {save.state === "failed" ? <button type="button" className="link err" onClick={() => save.flush().catch((e) => toast(messageOf(e), true))}>Not saved. Try again</button> : <span className="meta" role="status">{save.state === "saved" ? "Changes save automatically" : "Saving…"}</span>}</div>
      {learned}
      {area("tone", "Describe how you sound", "Plain and warm. Short sentences, specific numbers, no hype.", 1000)}
      <div className="field"><span className="label" id="tones">Tone</span><div className="chips" role="group" aria-labelledby="tones">{[...new Set([...TONES, ...v.tones])].map((t) => <button key={t} type="button" className="chip" aria-pressed={v.tones.includes(t)} onClick={() => set({ tones: v.tones.includes(t) ? v.tones.filter((x) => x !== t) : [...v.tones, t] })}>{t}</button>)}</div></div>
      <div className="split">
        <Words id="use" label="Words we use" placeholder="Add a word" value={v.useWords} onChange={(useWords) => set({ useWords })} />
        <Words id="avoid" label="Never say" placeholder="Add a word" value={v.bannedWords} onChange={(bannedWords) => set({ bannedWords })} />
      </div>
      {area("about", "Who you are and what you do", "I run a two-person bakery and write about small business", 2000)}
      {area("audience", "Who you write for", "Other shop owners, mostly in their first few years", 1000)}
      <div className="field"><label htmlFor="cta">What you usually ask readers to do</label><input id="cta" maxLength={300} value={v.callToAction} placeholder="Reply with their own experience" onChange={(e) => set({ callToAction: e.target.value })} /></div>
      <section className="section"><div><h3>Per-channel rules</h3><p className="meta">Extra instructions for one channel. Its own limits are always followed.</p></div>
        {!ruled.length && <p className="muted">Connect a channel first. Its rules go here.</p>}
        <ul className="rows">{ruled.map((p) => {
          const rule = v.channelRules[p.id] ?? "";
          return (
            <li className="row" key={p.id} style={{ alignItems: "flex-start" }}><Glyph id={p.id} name={p.name} size="s" />
              <span className="grow"><b style={{ fontWeight: 500 }}>{p.name}</b>{editing === p.id ? <textarea aria-label={`Rules for ${p.name}`} autoFocus maxLength={1000} style={{ marginTop: 8, minHeight: 72 }} value={rule} placeholder="At most three hashtags, line breaks between ideas" onChange={(e) => { const { [p.id]: _, ...rest } = v.channelRules; set({ channelRules: e.target.value ? { ...rest, [p.id]: e.target.value } : rest }); }} /> : <><br /><span className="muted">{rule || "No extra rules"}</span></>}</span>
              <button type="button" className="link quiet" onClick={() => setEditing(editing === p.id ? null : p.id)}>{editing === p.id ? "Done" : rule ? "Edit" : "Add"}</button></li>
          );
        })}</ul></section>
      <section className="section"><div className="between"><div><h3>Examples</h3><p className="meta">Paste two or three posts you&apos;re happy with. This helps more than any description.</p></div>
        <div className="actions"><button type="button" className="btn small" disabled={v.samples.length >= 10} onClick={() => setV({ ...v, samples: [...v.samples, ""] })}>Add example</button><button type="button" className="btn small" onClick={() => setTesting(true)}>Test voice</button></div></div>
        {v.samples.map((s, i) => (
          <div className="inline" key={i}><textarea aria-label={`Example post ${i + 1}`} maxLength={5000} value={s} onChange={(e) => set({ samples: v.samples.map((x, n) => (n === i ? e.target.value : x)) })} /><button type="button" className="btn ghost icon" aria-label={`Remove example ${i + 1}`} onClick={() => set({ samples: v.samples.filter((_, n) => n !== i) })}><Icon name="close" size={16} /></button></div>
        ))}</section>
      <div className="field"><label htmlFor="website">Start from your website</label>
        <div className="inline"><input id="website" value={v.website} maxLength={500} placeholder="yoursite.com" onChange={(e) => set({ website: e.target.value })} /><button type="button" className="btn" disabled={!!busy || v.website.trim().length < 3} onClick={learn}>{busy === "learn" ? "Reading…" : "Fill in from it"}</button></div>
        <span className="help">WePosted reads that one page and rewrites your description, who you are and who you write for.</span></div>
      {testing && (
        <Dialog title="Test voice" onClose={() => { setTesting(false); setSample(""); }}>
          <form className="inline" onSubmit={(e) => { e.preventDefault(); run("test", async () => { await save.flush(); setSample((await api<{ body: string }>("POST", "/ai/generate", { prompt: idea, length: "short" })).body); }); }}><input autoFocus aria-label="A topic" maxLength={2000} value={idea} placeholder="Something we learned this week" onChange={(e) => setIdea(e.target.value)} /><button className="btn primary" disabled={!!busy || idea.trim().length < 3}>{busy === "test" ? "Writing…" : "Write"}</button></form>
          {sample ? <div className="suggest" aria-live="polite"><p className="prose">{sample}</p></div> : <p className="muted">Give it a topic to see how a short post would sound. Nothing is saved.</p>}
        </Dialog>
      )}
    </>
  );
}
