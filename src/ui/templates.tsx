"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";
import { Confirm, Dialog, useAction } from "./feedback";
import { WEEKDAYS } from "./format";
import { Head } from "./head";
import { Glyph, Icon } from "./icons";
import { Menu } from "./menu";
import type { PlatformInfo, PostingSet, Template, Workspace } from "./types";

const timeText = (t: PostingSet["timing"]) => (t.mode === "at" ? `${t.weekday == null ? "Next day" : WEEKDAYS[t.weekday]} at ${t.time}` : t.mode === "now" ? "Post now" : "Next queue time");

export function Templates({ sets, templates, platforms, workspace, pillar }: { sets: PostingSet[]; templates: Template[]; platforms: PlatformInfo[]; workspace: Workspace; pillar?: string }) {
  const [openId, setOpenId] = useState(sets[0]?.id);
  const [set, setSet] = useState<PostingSet | "new" | null>(null);
  const [template, setTemplate] = useState<Template | "new" | null>(null);
  const [gone, setGone] = useState<{ path: string; name: string } | null>(null);
  const { busy, run } = useAction();
  const router = useRouter();
  const info = (id: string) => platforms.find((p) => p.id === id);
  const names = (ids: string[]) => ids.map((id) => info(id)?.name ?? id).join(", ");
  const open = sets.find((s) => s.id === openId) ?? sets[0];
  const pillars = [...new Set([...workspace.pillars, ...templates.map((t) => t.pillar)])].filter(Boolean);
  const shown = pillar ? templates.filter((t) => t.pillar === pillar) : templates;
  const marks = (ids: string[]) => <span className="glyphs" role="img" aria-label={names(ids)}>{ids.map((id) => <Glyph key={id} id={id} name={info(id)?.name ?? id} size="s" />)}</span>;
  return (
    <>
      <Head title="Templates">{templates.length > 0 && <button type="button" className="btn" onClick={() => setTemplate("new")}>New template</button>}{sets.length > 0 && <button type="button" className="btn primary" onClick={() => setSet("new")}>New posting set</button>}</Head>
      <div className={`page templates-page${open ? " open" : ""}`}>
        <div className="stack">
          <section className="section"><div><h2>Posting sets</h2><p className="meta">Channels, timing and extras you reuse in one click</p></div>
            {sets.length ? <div className="grid">{sets.map((s) => (
              <button key={s.id} type="button" className="card pick" aria-pressed={s === open} onClick={() => setOpenId(s.id)}><span className="between"><b>{s.name}</b>{marks(s.platforms)}</span>
                <span className="meta">{[timeText(s.timing), s.firstComment && "first comment", s.signature ? "signature" : ""].filter(Boolean).join(" · ")}</span></button>
            ))}</div> : <div className="empty"><b>No posting sets yet</b><p>Save the channels and timing you use together, such as a launch or a quick take.</p><button type="button" className="btn primary" onClick={() => setSet("new")}>New posting set</button></div>}
          </section>
          <section className="section"><div className="between"><h2>Templates</h2>
            {pillars.length > 0 && <nav className="chips" aria-label="Pillar">{["", ...pillars].map((p) => <Link key={p} className={`chip${(pillar ?? "") === p ? " on" : ""}`} scroll={false} href={p ? `/templates?pillar=${encodeURIComponent(p)}` : "/templates"} aria-current={(pillar ?? "") === p || undefined}>{p || "All"}</Link>)}</nav>}</div>
            {shown.length ? <div className="grid">{shown.map((t) => (
              <article key={t.id} className="card"><div className="between" style={{ flexWrap: "nowrap" }}><h3 className="clip">{t.name}</h3>
                <Menu className="btn icon ghost small" align="end" name={`Actions for ${t.name}`} label={<Icon name="more" />}><button type="button" className="opt" onClick={() => setTemplate(t)}>Edit</button><button type="button" className="opt err" onClick={() => setGone({ path: `/templates/${t.id}`, name: t.name })}>Delete…</button></Menu></div>
                <p className="muted three">{t.body}</p>
                <div className="between"><span className="actions">{t.pillar && <span className="tag plain">{t.pillar}</span>}<span className="meta">{t.used ? `Used ${t.used}×` : "Not used yet"}</span></span>
                  <button type="button" className="btn small" disabled={!!busy} onClick={() => run(t.id, async () => { const p = await api<{ id: string }>("POST", `/templates/${t.id}/use`); router.push(`/compose/${p.id}`); })}>{busy === t.id ? "Opening…" : "Use"}</button></div></article>
            ))}</div> : <div className="empty"><b>{pillar ? "No templates in this pillar" : "No templates yet"}</b><p>Keep the shape of a post you write often, like a weekly update, and start from it next time.</p><button type="button" className="btn" onClick={() => setTemplate("new")}>New template</button></div>}
          </section>
        </div>
        {open && (
          <aside className="card" aria-label={open.name}>
            <div className="between" style={{ flexWrap: "nowrap" }}><div><span className="meta">Posting set</span><h2>{open.name}</h2></div>
              <Menu className="btn icon ghost small" align="end" name={`Actions for ${open.name}`} label={<Icon name="more" />}><button type="button" className="opt" onClick={() => setSet(open)}>Edit</button><button type="button" className="opt err" onClick={() => setGone({ path: `/sets/${open.id}`, name: open.name })}>Delete…</button></Menu></div>
            <div className="section" style={{ gap: 8 }}><h3>Channels</h3>{open.platforms.map((id) => <span key={id} className="actions"><Glyph id={id} name={info(id)?.name ?? id} size="s" />{info(id)?.name ?? id}</span>)}</div>
            <div className="section" style={{ gap: 4 }}><h3>Timing</h3><p>{timeText(open.timing)}</p></div>
            {open.firstComment && <div className="section" style={{ gap: 4 }}><h3>First comment</h3><p className="prose">{open.firstComment}</p><p className="meta">{names(open.platforms.filter((id) => info(id)?.firstComment)) || "None of these channels"} only</p></div>}
            {open.signature && <div className="section" style={{ gap: 4 }}><h3>Signature</h3><p className="prose">{workspace.signatures.find((s) => s.name === open.signature)?.text ?? <span className="warn">“{open.signature}” no longer exists</span>}</p></div>}
            <Link className="btn primary wide" href={`/compose?set=${open.id}`}>Use in new post</Link>
          </aside>
        )}
      </div>
      {set && <SetForm set={set === "new" ? null : set} platforms={platforms} workspace={workspace} onClose={() => setSet(null)} onSaved={(s) => setOpenId(s.id)} />}
      {template && <TemplateForm template={template === "new" ? null : template} pillars={pillars} onClose={() => setTemplate(null)} />}
      {gone && <Confirm title={`Delete “${gone.name}”?`} body="Posts you made with it stay as they are." confirm="Delete" onClose={() => setGone(null)} action={async () => { await api("DELETE", gone.path); router.refresh(); }} />}
    </>
  );
}

const Buttons = ({ busy, ready }: { busy: boolean; ready: boolean }) => <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button className="btn primary" disabled={busy || !ready}>{busy ? "Saving…" : "Save"}</button></div>;

function TemplateForm({ template, pillars, onClose }: { template: Template | null; pillars: string[]; onClose: () => void }) {
  const [v, setV] = useState({ name: template?.name ?? "", body: template?.body ?? "", pillar: template?.pillar ?? "" });
  const { busy, run } = useAction();
  const router = useRouter();
  return (
    <Dialog title={template ? "Edit template" : "New template"} onClose={onClose}>
      <form className="section" style={{ gap: 24 }} onSubmit={(e) => { e.preventDefault(); run("save", async () => { await api(template ? "PATCH" : "POST", template ? `/templates/${template.id}` : "/templates", v); router.refresh(); onClose(); }); }}>
        <div className="field"><label htmlFor="t-name">Name</label><input id="t-name" autoFocus maxLength={80} value={v.name} placeholder="Weekly ship log" onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
        <div className="field"><label htmlFor="t-body">Text to start from</label><textarea id="t-body" style={{ minHeight: 160 }} maxLength={20000} value={v.body} placeholder={"This week we shipped:\n\nWhat surprised us:\n\nNext week:"} onChange={(e) => setV({ ...v, body: e.target.value })} /></div>
        {pillars.length > 0 && <div className="field"><label htmlFor="t-pillar">Pillar</label><select id="t-pillar" value={v.pillar} onChange={(e) => setV({ ...v, pillar: e.target.value })}><option value="">None</option>{pillars.map((p) => <option key={p}>{p}</option>)}</select></div>}
        <Buttons busy={!!busy} ready={Boolean(v.name.trim() && v.body.trim())} />
      </form>
    </Dialog>
  );
}

function SetForm({ set, platforms, workspace, onClose, onSaved }: { set: PostingSet | null; platforms: PlatformInfo[]; workspace: Workspace; onClose: () => void; onSaved: (s: PostingSet) => void }) {
  const [name, setName] = useState(set?.name ?? "");
  const [picked, setPicked] = useState(set?.platforms ?? []);
  const [mode, setMode] = useState(set?.timing.mode ?? "queue");
  const [time, setTime] = useState(set?.timing.mode === "at" ? set.timing.time : "10:30");
  const [weekday, setWeekday] = useState(set?.timing.mode === "at" && set.timing.weekday != null ? String(set.timing.weekday) : "");
  const [comment, setComment] = useState(set?.firstComment ?? "");
  const [signature, setSignature] = useState(set?.signature ?? "");
  const { busy, run } = useAction();
  const router = useRouter();
  const offered = platforms.filter((p) => p.connected || set?.platforms.includes(p.id));
  const replies = platforms.filter((p) => p.firstComment && picked.includes(p.id));
  const save = () => run("save", async () => {
    const timing = mode === "at" ? { mode, time, ...(weekday ? { weekday: Number(weekday) } : {}) } : { mode };
    onSaved(await api<PostingSet>(set ? "PATCH" : "POST", set ? `/sets/${set.id}` : "/sets", { name, platforms: picked, timing, firstComment: replies.length ? comment : "", signature }));
    router.refresh();
    onClose();
  });
  return (
    <Dialog title={set ? "Edit posting set" : "New posting set"} onClose={onClose}>
      <form className="section" style={{ gap: 24 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="field"><label htmlFor="s-name">Name</label><input id="s-name" autoFocus maxLength={80} value={name} placeholder="Launch day" onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><span className="label">Channels</span><div className="chips">{!offered.length && <span className="muted">Connect a channel first, then choose it here.</span>}{offered.map((p) => <label className="chan" key={p.id}><input type="checkbox" checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} /><Glyph id={p.id} name={p.name} bare />{p.name}</label>)}</div></div>
        <div className="field"><span className="label">Timing</span><div className="seg" role="group" aria-label="Timing" style={{ justifySelf: "start" }}>{([["queue", "Next queue time"], ["at", "Set a time"], ["now", "Now"]] as const).map(([id, text]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}>{text}</button>)}</div>
          {mode === "at" && <div className="pair"><select aria-label="Day" value={weekday} onChange={(e) => setWeekday(e.target.value)}><option value="">Next day</option>{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select><input type="time" aria-label="Time" required value={time} onChange={(e) => setTime(e.target.value)} /></div>}
          <span className="help">You still confirm the time before anything goes out.</span></div>
        {replies.length > 0 && <div className="field"><label htmlFor="s-comment">First comment</label><textarea id="s-comment" style={{ minHeight: 64 }} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} /><span className="help">Posted as a reply on {replies.map((p) => p.name).join(" and ")}.</span></div>}
        {workspace.signatures.length > 0 && <div className="field"><label htmlFor="s-sign">Signature</label><select id="s-sign" value={signature} onChange={(e) => setSignature(e.target.value)}><option value="">None</option>{workspace.signatures.map((s) => <option key={s.name}>{s.name}</option>)}</select></div>}
        <Buttons busy={!!busy} ready={Boolean(name.trim() && picked.length)} />
      </form>
    </Dialog>
  );
}
