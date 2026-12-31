"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "./api";
import { Dialog, useAction, useToast } from "./feedback";
import { WEEKDAYS } from "./format";
import { Icon } from "./icons";
import type { Slot, Workspace } from "./types";

export function WorkspaceForm({ workspace }: { workspace: Workspace }) {
  const [name, setName] = useState(workspace.name);
  const [timezone, setTimezone] = useState(workspace.timezone);
  const [zones, setZones] = useState<string[]>([]);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  useEffect(() => {
    // The browser may use names the full list leaves out, such as UTC, so the current value is always added.
    setZones([...new Set(["UTC", workspace.timezone, ...Intl.supportedValuesOf("timeZone")])].sort());
  }, [workspace.timezone]);
  return (
    <form className="form" onSubmit={(e) => {
      e.preventDefault();
      run("save", async () => {
        await api("PATCH", "/workspace", { name, timezone });
        toast("Saved.");
        router.refresh();
      });
    }}>
      <div className="field"><label htmlFor="name">Brand name</label><input id="name" required maxLength={80} value={name} placeholder="Your name or business" onChange={(e) => setName(e.target.value)} /></div>
      <div className="field"><label htmlFor="tz">Time zone</label>
        <select id="tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>{(zones.length ? zones : [timezone]).map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}</select>
        <span className="help">Every time in WePosted uses this. Posts you already approved keep their exact moment.</span></div>
      <div><button className="btn primary" disabled={!!busy || !name.trim()}>{busy ? "Saving…" : "Save"}</button></div>
    </form>
  );
}

/** Asks for the name, because this can't be undone. */
export function DeleteBrand({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const { busy, run } = useAction();
  return (
    <section className="section">
      <div><h2>Delete this brand</h2><p className="muted">Its posts, strategy, files and numbers are deleted for good. What is already published stays up. A paid plan isn&apos;t cancelled by this.</p></div>
      <div><button type="button" className="btn err" onClick={() => { setTyped(""); setOpen(true); }}>Delete {name}…</button></div>
      {open && <Dialog title={`Delete ${name}?`} onClose={() => setOpen(false)}>
        <form className="section" style={{ gap: 20 }} onSubmit={(e) => { e.preventDefault(); run("delete", async () => { await api("POST", "/workspace/delete", { name: typed }); window.location.assign("/home"); await new Promise(() => {}); }); }}>
          <p className="muted">Everything in this brand is deleted, and approved posts won&apos;t go out. This can&apos;t be undone.</p>
          <div className="field"><label htmlFor="sure-name">Type {name} to confirm</label><input id="sure-name" autoFocus autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></div>
          <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button className="btn primary" disabled={!!busy || typed.trim() !== name.trim()}>{busy ? "Deleting…" : "Delete for good"}</button></div>
        </form>
      </Dialog>}
    </section>
  );
}

/** A file with everything made in the open brand. */
export function CopyOfBrand({ name }: { name: string }) {
  const { busy, run } = useAction();
  const toast = useToast();
  return (
    <section className="section">
      <div><h2>Take a copy</h2><p className="muted">One file with the posts, strategy, articles and checks in {name}, and a link to each picture and video. The links work for a day.</p></div>
      <div><button type="button" className="btn" disabled={!!busy} onClick={() => run("copy", async () => {
        const href = URL.createObjectURL(new Blob([JSON.stringify(await api("GET", "/workspace/export"), null, 2)], { type: "application/json" }));
        const link = Object.assign(document.createElement("a"), { href, download: `${name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "brand"}.json` });
        link.click();
        setTimeout(() => URL.revokeObjectURL(href), 10_000);
        toast("Saved to your downloads.");
      })}>{busy ? "Getting it ready…" : `Download ${name}`}</button></div>
    </section>
  );
}

/** Asks for the email address, because this can't be undone. */
export function DeleteAccount({ email, paid }: { email: string; paid: boolean }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const { busy, run } = useAction();
  return (
    <section className="section">
      <div><h2>Delete your account</h2><p className="muted">Your brand is deleted for good. What is already published stays up.{paid && " A paid plan ends, and you aren\u2019t charged again."}</p></div>
      <div><button type="button" className="btn err" onClick={() => { setTyped(""); setOpen(true); }}>Delete my account…</button></div>
      {open && <Dialog title="Delete your account?" onClose={() => setOpen(false)}>
        <form className="section" style={{ gap: 20 }} onSubmit={(e) => { e.preventDefault(); run("delete", async () => { await api("POST", "/account/delete", { email: typed }); window.location.assign("/"); await new Promise(() => {}); }); }}>
          <p className="muted">Your brand, posts, files and connected channels are deleted, and approved posts won&apos;t go out. This can&apos;t be undone.</p>
          <div className="field"><label htmlFor="sure-email">Type {email} to confirm</label><input id="sure-email" type="email" autoFocus autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></div>
          <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button className="btn primary" disabled={!!busy || typed.trim().toLowerCase() !== email.toLowerCase()}>{busy ? "Deleting…" : "Delete for good"}</button></div>
        </form>
      </Dialog>}
    </section>
  );
}

const WEEK = [1, 2, 3, 4, 5, 6, 0];
/** The weekly times that "next queue time" picks from. Each change saves at once. */
export function QueueForm({ slots, platforms }: { slots: Slot[]; platforms: { id: string; name: string; connected: boolean }[] }) {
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
            <div className="row slots" key={d}>
              <span>{WEEKDAYS[d]}</span>
              <span className="actions">{mine.length ? mine.map((s) => (
                <span className="slot" key={`${s.time}${s.platform}`}>{s.time}{s.platform ? ` ${nameOf(s.platform)}` : ""}<button type="button" disabled={!!busy} aria-label={`Remove ${WEEKDAYS[d]} ${s.time}`} onClick={() => save(list.filter((x) => x !== s))}><Icon name="close" size={12} /></button></span>
              )) : <span className="muted">No times</span>}</span>
            </div>
          );
        })}
      </div>
      <form className="actions" onSubmit={(e) => { e.preventDefault(); save([...list, ...days.map((weekday) => ({ weekday, time, platform: platform || null }))]); }}>
        <select aria-label="Day" value={day} onChange={(e) => setDay(e.target.value)}><option value="weekdays">Weekdays</option><option value="all">Every day</option>{WEEK.map((d) => <option key={d} value={d}>{WEEKDAYS[d]}</option>)}</select>
        <input aria-label="Time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
        <select aria-label="Channel" value={platform} onChange={(e) => setPlatform(e.target.value)}><option value="">All channels</option>{platforms.filter((p) => p.connected).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <button className="btn" disabled={!!busy}>Add time</button>
      </form>
    </div>
  );
}
