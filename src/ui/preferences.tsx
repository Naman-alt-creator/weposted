"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "./api";
import { useAction, useToast } from "./feedback";
import { WEEKDAYS } from "./format";
import { Icon } from "./icons";
import type { Slot, Workspace } from "./types";

/** Creates the workspace during setup, or changes an existing one. */
export function WorkspaceForm({ workspace, next }: { workspace?: Workspace; next?: string }) {
  const [name, setName] = useState(workspace?.name ?? "");
  const [timezone, setTimezone] = useState(workspace?.timezone ?? "UTC");
  const [zones, setZones] = useState<string[]>([]);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  useEffect(() => {
    // The browser may use names the full list leaves out, such as UTC, so the current value is always added.
    const here = workspace?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    setZones([...new Set(["UTC", here, ...Intl.supportedValuesOf("timeZone")])].sort());
    setTimezone(here);
  }, [workspace?.timezone]);
  return (
    <form className="form" onSubmit={(e) => {
      e.preventDefault();
      run("save", async () => {
        await api(workspace ? "PATCH" : "POST", "/workspace", { name, timezone });
        if (next) router.push(next); else toast("Saved.");
        router.refresh();
      });
    }}>
      <div className="field"><label htmlFor="name">Workspace name</label><input id="name" required maxLength={80} value={name} placeholder="Your name or business" onChange={(e) => setName(e.target.value)} /></div>
      <div className="field"><label htmlFor="tz">Timezone</label>
        <select id="tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>{(zones.length ? zones : [timezone]).map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}</select>
        <span className="help">Every time in WePosted uses this.{workspace ? " Posts already scheduled keep their exact moment." : ""}</span></div>
      <div><button className="btn primary" disabled={!!busy || !name.trim()}>{busy ? "Saving…" : workspace ? "Save" : "Continue"}</button></div>
    </form>
  );
}

const WEEK = [1, 2, 3, 4, 5, 6, 0];
/** The weekly times that "next queue time" picks from. Each change saves at once. */
export function QueueForm({ slots, platforms }: { slots: Slot[]; platforms: { id: string; name: string }[] }) {
  const [list, setList] = useState(slots);
  const [day, setDay] = useState("1");
  const [time, setTime] = useState("09:00");
  const [platform, setPlatform] = useState("");
  const { busy, run } = useAction();
  const router = useRouter();
  const nameOf = (id: string) => platforms.find((p) => p.id === id)?.name ?? id;
  const save = (next: Slot[]) => run("save", async () => { const r = await api<{ slots: Slot[] }>("PUT", "/queue", { slots: next }); setList(r.slots.map((s) => ({ ...s, platform: s.platform ?? null }))); router.refresh(); });
  const days = day === "weekdays" ? [1, 2, 3, 4, 5] : day === "all" ? WEEK : [Number(day)];
  return (
    <div className="form">
      <div className="rows">
        {WEEK.map((d) => {
          const mine = list.filter((s) => s.weekday === d).sort((a, b) => a.time.localeCompare(b.time));
          return (
            <div className="row slots" key={d} style={{ display: "grid" }}>
              <span>{WEEKDAYS[d]}</span>
              <span className="actions">{mine.length ? mine.map((s) => (
                <span className="slot" key={`${s.time}${s.platform}`}>{s.time}{s.platform ? ` ${nameOf(s.platform)}` : ""}<button type="button" className="btn ghost icon" style={{ minHeight: 24, minWidth: 24, padding: 4 }} disabled={!!busy} aria-label={`Remove ${WEEKDAYS[d]} ${s.time}`} onClick={() => save(list.filter((x) => x !== s))}><Icon name="close" size={12} /></button></span>
              )) : <span className="muted">No times</span>}</span>
            </div>
          );
        })}
      </div>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); save([...list, ...days.map((weekday) => ({ weekday, time, platform: platform || null }))]); }}>
        <select aria-label="Day" value={day} onChange={(e) => setDay(e.target.value)}><option value="weekdays">Weekdays</option><option value="all">Every day</option>{WEEK.map((d) => <option key={d} value={d}>{WEEKDAYS[d]}</option>)}</select>
        <input aria-label="Time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
        <select aria-label="Platform" value={platform} onChange={(e) => setPlatform(e.target.value)}><option value="">All platforms</option>{platforms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <button className="btn" disabled={!!busy}>Add time</button>
      </form>
    </div>
  );
}
