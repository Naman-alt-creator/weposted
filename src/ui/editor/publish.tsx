"use client";
import { useEffect, useState } from "react";
import { api } from "../api";
import { Dialog, useAction, useToast } from "../feedback";
import { addDays, clock, dayKey, plural, STATUS, when } from "../format";
import { Glyph } from "../icons";
import type { PostingSet, Version } from "../types";

type Timing = PostingSet["timing"];
type Mode = "queue" | "at" | "now";

/** Pick which versions go out, and when. Nothing leaves WePosted without passing through here. */
export function Publish({ versions, timezone, on, timing, before, onDone, onClose }: { versions: Version[]; timezone: string; on?: string; timing?: Timing; before: () => Promise<void>; onDone: (all: boolean) => Promise<void>; onClose: () => void }) {
  const open = versions.filter((v) => v.status === "draft" || v.status === "scheduled");
  // Drafts start ticked. Versions that already have a time only change when they are ticked on purpose.
  const [picks, setPicks] = useState<Record<string, boolean>>({});
  const picked = (v: Version) => v.ready && (picks[v.id] ?? v.status === "draft");
  const [mode, setMode] = useState<Mode>(on ? "at" : timing?.mode ?? "queue");
  const [at, setAt] = useState("");
  const [sure, setSure] = useState(false);
  const { busy, run } = useAction();
  const toast = useToast();
  useEffect(() => {
    const now = new Date().toISOString();
    const tomorrow = addDays(dayKey(now, timezone), 1);
    if (timing?.mode !== "at") { setAt(on ? `${on}T09:00` : `${tomorrow}T${clock(now, timezone).slice(0, 2)}:00`); return; }
    // The set's time on the day asked for, or the next time it comes around.
    let day = on ?? (clock(now, timezone) < timing.time ? dayKey(now, timezone) : tomorrow);
    if (!on && timing.weekday != null) while (new Date(`${day}T00:00Z`).getUTCDay() !== timing.weekday) day = addDays(day, 1);
    setAt(`${day}T${timing.time}`);
  }, [timezone, on, timing]);
  if (!open.length) return null;
  const chosen = open.filter(picked);
  const go = () => run("go", async () => {
    await before();
    const r = await api<{ scheduled: Version[]; failed: { platform: string; reason: string }[] }>("POST", `/posts/${open[0].postId}/schedule`, { versionIds: chosen.map((v) => v.id), mode, ...(mode === "at" ? { at } : {}) });
    r.failed.forEach((f) => toast(f.reason, true));
    if (r.scheduled.length) toast(mode === "now" ? "Publishing now." : `${plural(r.scheduled.length, "post")} approved.`);
    await onDone(mode !== "now" && !r.failed.length && chosen.length === open.length); // everything has a time
    onClose();
  });
  const label = mode === "now" ? `Publish ${plural(chosen.length, "post")} now` : `Approve ${plural(chosen.length, "post")}`;
  return (
    <Dialog title={sure ? `Publish ${plural(chosen.length, "post")} now?` : "When should it go out?"} onClose={onClose}>
      <ul className="rows">
        {(sure ? chosen : open).map((v) => (
          <li key={v.id}><label className="row" style={{ cursor: v.ready && !sure ? "pointer" : "default" }}>
            {!sure && <input type="checkbox" disabled={!v.ready} checked={picked(v)} onChange={(e) => setPicks({ ...picks, [v.id]: e.target.checked })} />}
            <Glyph id={v.platform} name={v.platformName} />
            <span className="grow">{v.platformName} <span className="muted">{v.account?.handle}</span>{!v.ready && <><br /><span className="err">{v.issues.find((i) => i.level === "block")?.message}</span></>}</span>
            {v.ready && !sure && (v.status === "scheduled" || v.outdated) && <span className="meta">{v.status === "scheduled" ? when(v.scheduledAt!, timezone) : v.outdated ? "original changed" : STATUS[v.status]}</span>}
          </label></li>
        ))}
      </ul>
      {sure ? <p className="muted">People can see them straight away. To take one down later, delete it on the platform.</p> : (
        <>
          <div className="actions">
            <div className="seg" role="group" aria-label="When">{([["queue", "Next queue time"], ["at", "Pick a time"], ["now", "Now"]] as const).map(([id, text]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}>{text}</button>)}</div>
          </div>
          {mode === "at" && <input type="datetime-local" aria-label={`Date and time in ${timezone}`} value={at} onChange={(e) => setAt(e.target.value)} />}
          <p className="muted">{mode === "queue" ? "Each version takes the next free time in your weekly queue for its channel." : mode === "at" ? `Times are in ${timezone.replaceAll("_", " ")}.` : "You'll be asked once more before anything goes live."}</p>
        </>
      )}
      <div className="foot">
        <button type="button" className="btn" onClick={(e) => (sure ? setSure(false) : e.currentTarget.closest("dialog")?.close())}>{sure ? "Back" : "Cancel"}</button>
        <button type="button" className="btn primary" disabled={!!busy || !chosen.length || (mode === "at" && !at)} onClick={() => (mode === "now" && !sure ? setSure(true) : go())}>{busy ? "Working…" : sure ? "Publish now" : label}</button>
      </div>
    </Dialog>
  );
}
