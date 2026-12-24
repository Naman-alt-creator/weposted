"use client";
import { useEffect, useState } from "react";
import { api } from "../api";
import { Dialog, useAction, useToast } from "../feedback";
import { clock, dayKey, plural, STATUS, when } from "../format";
import { Glyph } from "../icons";
import type { Version } from "../types";

type Mode = "queue" | "at" | "now";

/** Pick which versions go out, and when. Nothing leaves WePosted without passing through here. */
export function Publish({ versions, timezone, on, before, onDone }: { versions: Version[]; timezone: string; on?: string; before: () => Promise<void>; onDone: () => Promise<void> }) {
  const open = versions.filter((v) => v.status === "draft" || v.status === "scheduled");
  // Drafts start ticked. Versions that already have a time only change when they are ticked on purpose.
  const [picks, setPicks] = useState<Record<string, boolean>>({});
  const picked = (v: Version) => v.ready && (picks[v.id] ?? v.status === "draft");
  const [mode, setMode] = useState<Mode>(on ? "at" : "queue");
  const [at, setAt] = useState("");
  const [sure, setSure] = useState(false);
  const { busy, run } = useAction();
  const toast = useToast();
  useEffect(() => { const t = new Date(Date.now() + 86400_000).toISOString(); setAt(on ? `${on}T09:00` : `${dayKey(t, timezone)}T${clock(t, timezone).slice(0, 2)}:00`); }, [timezone, on]);
  if (!open.length) return null;
  const chosen = open.filter(picked);
  const go = () => run("go", async () => {
    await before();
    const r = await api<{ scheduled: Version[]; failed: { platform: string; reason: string }[] }>("POST", `/posts/${open[0].postId}/schedule`, { versionIds: chosen.map((v) => v.id), mode, ...(mode === "at" ? { at } : {}) });
    r.failed.forEach((f) => toast(f.reason, true));
    if (r.scheduled.length) toast(mode === "now" ? "Publishing now." : `Scheduled ${plural(r.scheduled.length, "post")}.`);
    setPicks({});
    await onDone();
  }).finally(() => setSure(false));
  const label = mode === "now" ? `Publish ${plural(chosen.length, "post")} now` : `Schedule ${plural(chosen.length, "post")}`;
  return (
    <section className="section">
      <h2>Publish</h2>
      <ul className="rows">
        {open.map((v) => (
          <li key={v.id}><label className="row" style={{ cursor: v.ready ? "pointer" : "default" }}>
            <input type="checkbox" disabled={!v.ready} checked={picked(v)} onChange={(e) => setPicks({ ...picks, [v.id]: e.target.checked })} />
            <Glyph id={v.platform} name={v.platformName} />
            <span className="grow"><span>{v.platformName}</span> <span className="muted">{v.account?.handle}</span>{!v.ready && <><br /><span className="muted">{v.issues.find((i) => i.level === "block")?.message}</span></>}</span>
            <span className={`meta${v.ready ? "" : " alert"}`}>{!v.ready ? "not ready" : v.status === "scheduled" ? when(v.scheduledAt!, timezone) : v.outdated ? "original changed" : STATUS[v.status]}</span>
          </label></li>
        ))}
      </ul>
      <div className="filters">
        <div className="switch" role="group" aria-label="When">{([["queue", "Next queue time"], ["at", "Pick a time"], ["now", "Now"]] as const).map(([id, text]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}>{text}</button>)}</div>
        {mode === "at" && <input type="datetime-local" aria-label={`Date and time in ${timezone}`} value={at} onChange={(e) => setAt(e.target.value)} />}
        <button className="btn go" disabled={!!busy || !chosen.length || (mode === "at" && !at)} onClick={() => (mode === "now" ? setSure(true) : go())}>{busy ? "Working…" : label}</button>
      </div>
      <p className="muted">{mode === "queue" ? "Each version takes the next free time in your weekly queue for its platform." : mode === "at" ? `Times are in ${timezone.replaceAll("_", " ")}.` : "These go live as soon as you confirm."}</p>
      {sure && (
        <Dialog title={label.replace(" now", "") + " now?"} onClose={() => setSure(false)}>
          <ul className="rows">{chosen.map((v) => <li className="row" key={v.id}><Glyph id={v.platform} name={v.platformName} />{v.platformName} <span className="muted">{v.account?.handle}</span></li>)}</ul>
          <p className="muted">People can see them straight away. To take one down later, delete it on the platform.</p>
          <div className="foot"><button className="btn" onClick={() => setSure(false)}>Cancel</button><button className="btn go" disabled={!!busy} onClick={go}>{busy ? "Publishing…" : "Publish now"}</button></div>
        </Dialog>
      )}
    </section>
  );
}
