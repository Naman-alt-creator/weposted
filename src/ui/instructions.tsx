"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { addDays } from "@/core/time";
import { api, messageOf } from "./api";
import { Preview, type Shown } from "./editor/preview";
import { Dialog, useAction } from "./feedback";
import { dayText } from "./format";
import { Glyph } from "./icons";
import type { Agent, Sample } from "./types";

type Rule = Agent["own"][number];
const FROM = { post: "Written from your latest post.", idea: "Written from the best idea in your strategy.", about: "Written from what you told WePosted about yourself." };

/** How long an instruction applies: always, or up to a day. */
function Lasts({ id, today, value, onChange }: { id: string; today: string; value: string | null; onChange: (until: string | null) => void }) {
  return (
    <div className="actions">
      <div className="seg" role="group" aria-label="How long it applies"><button type="button" aria-pressed={value === null} onClick={() => onChange(null)}>Always</button><button type="button" aria-pressed={value !== null} onClick={() => onChange(value ?? addDays(today, 7))}>Until a day</button></div>
      {value !== null && <input id={id} type="date" aria-label="Last day it applies" required min={today} value={value} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

const about = (r: Rule) => [r.over ? `Ended ${dayText(r.until!)}` : r.until ? `Until ${dayText(r.until)}` : "Always", r.added && `added ${dayText(r.added.slice(0, 10))}`].filter(Boolean).join(", ");

/** A pop-up for what one channel's agent should do: its own instructions, and the ones it shares with every channel. */
export function Instructions({ platform, platformName: name, onClose }: { platform: string; platformName: string; onClose: () => void }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [agent, setAgent] = useState<Agent | null>(null);
  const [failed, setFailed] = useState("");
  const [text, setText] = useState("");
  const [until, setUntil] = useState<string | null>(null);
  const [instead, setInstead] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ was: string; text: string; until: string | null } | null>(null);
  const [sample, setSample] = useState<Sample | null>(null);
  useEffect(() => { let here = true; api<Agent>("GET", `/agents/${platform}`).then((a) => here && setAgent(a), (e) => here && setFailed(messageOf(e))); return () => { here = false; }; }, [platform]);

  const change = async (body: object) => { setAgent(await api<Agent>("PATCH", `/agents/${platform}`, body)); setSample(null); router.refresh(); return true; };
  const add = async () => { if (await run("add", () => change({ add: text, until, ...(instead && { instead }) }))) { setText(""); setUntil(null); setInstead(null); return true; } };
  const shut = (e: React.MouseEvent<HTMLElement>) => { const d = e.currentTarget.closest("dialog"); return () => d?.close(); };
  const override = (rule: string) => { setInstead(rule); document.getElementById("tell")?.focus(); };

  return (
    <Dialog title={`${name} agent`} mark={<Glyph id={platform} name={name} />} closable onClose={onClose}>
      <div className="tell-body">
        <form className="tell" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <label htmlFor="tell" className="meta">New instruction for {name} only</label>
          <textarea id="tell" autoFocus rows={2} maxLength={500} value={text} placeholder="Open with a short story, then the lesson" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
          {instead && <p className="meta between"><span>On {name}, instead of “{instead}”</span><button type="button" className="link" onClick={() => setInstead(null)}>Keep both</button></p>}
          <div className="between"><Lasts id="tell-until" today={agent?.today ?? ""} value={until} onChange={setUntil} /><button className="btn primary" disabled={!!busy || !agent || !text.trim()}>{busy === "add" ? "Adding…" : "Add instruction"}</button></div>
        </form>

        {failed ? <p className="err">{failed}</p> : !agent ? <p className="muted" role="status">Loading its instructions…</p> : <>
          <section><h3>Only on {name}</h3>
            {agent.own.length ? <ul className="rows">{agent.own.map((r) => (
              <li key={r.text}>{editing?.was === r.text ? (
                <form className="row edit" onSubmit={async (e) => { e.preventDefault(); if (await run("save", () => change({ replace: r.text, add: editing.text, until: editing.until }))) setEditing(null); }}>
                  <textarea aria-label="Instruction" autoFocus required rows={2} maxLength={500} value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} />
                  <Lasts id="edit-until" today={agent.today} value={editing.until} onChange={(v) => setEditing({ ...editing, until: v })} />
                  <div className="between"><button type="button" className="btn small err" disabled={!!busy} onClick={async () => { if (await run("remove", () => change({ remove: r.text }))) setEditing(null); }}>Remove</button>
                    <span className="actions"><button type="button" className="btn small" onClick={() => setEditing(null)}>Cancel</button><button className="btn small primary" disabled={!!busy || !editing.text.trim()}>{busy === "save" ? "Saving…" : "Save"}</button></span></div>
                </form>
              ) : (
                <div className="row"><div className="grow"><p className={r.over ? "muted" : undefined}>{r.text}</p><p className="meta">{about(r)}{r.instead && <><br />Instead of “{r.instead}”</>}</p></div>
                  <button type="button" className="btn small" aria-label={`Edit "${r.text}"`} onClick={() => setEditing({ was: r.text, text: r.text, until: r.over ? null : r.until })}>Edit</button></div>
              )}</li>
            ))}</ul> : <p className="muted">Nothing yet. What you add above applies to every post it writes for {name}.</p>}
          </section>
          <section><div className="between"><h3>From all channels</h3><Link className="link quiet meta" href="/context#instructions">Change for all</Link></div>
            {agent.shared.length ? <ul className="rows">{agent.shared.map((r) => (
              <li key={r.text} className="row"><p className={`grow${r.replaced ? " muted" : ""}`}>{r.text}</p>{r.replaced ? <span className="meta">Replaced on {name}</span> : <button type="button" className="btn small" aria-label={`Override "${r.text}" on ${name}`} onClick={() => override(r.text)}>Override here</button>}</li>
            ))}</ul> : <p className="muted">You haven&apos;t given instructions for every channel.</p>}
          </section>
          {sample && <section><h3>Sample post</h3><Preview v={{ platform, platformName: name, body: sample.body as Shown["body"], content: sample.content, files: [], account: sample.account as Shown["account"], ...sample.look }} /><p className="meta">{FROM[sample.from]} It isn&apos;t saved.</p></section>}
        </>}
      </div>
      <div className="foot">
        <span className="meta grow">A sample uses 1 AI draft.</span>
        <button type="button" className="btn" disabled={!!busy || !agent} onClick={() => run("sample", async () => { setSample(await api<Sample>("POST", `/agents/${platform}/sample`)); requestAnimationFrame(() => document.querySelector(".tell-body > :last-child")?.scrollIntoView({ block: "start" })); })}>{busy === "sample" ? "Writing…" : sample ? "Write another sample" : "Preview a sample post"}</button>
        <button type="button" className="btn primary" disabled={!!busy} onClick={async (e) => { const close = shut(e); if (!text.trim() || (await add())) close(); }}>Done</button>
      </div>
    </Dialog>
  );
}
