"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type DragEvent } from "react";
import { api } from "./api";
import { Dialog, useAction, useToast } from "./feedback";
import { addDays, addMonths, clock, dayKey, dayName, localInput, MONTHS, nameOf, needsPerson, STATUS, when, WEEKDAYS } from "./format";
import { Glyph, Icon } from "./icons";
import type { Version } from "./types";

export type View = "month" | "week" | "day";
/** One post at one moment, with every platform it goes to then. */
type Entry = { key: string; postId: string; title: string; at: string; day: string; versions: Version[]; state: "scheduled" | "published" | "attention"; word: string };

const momentOf = (v: Version) => (v.publishedAt ?? v.scheduledAt)!;
function group(items: Version[], tz: string): Entry[] {
  const map = new Map<string, Version[]>();
  for (const v of items) {
    const key = `${v.postId}|${localInput(momentOf(v), tz)}`;
    map.set(key, [...(map.get(key) ?? []), v]);
  }
  return [...map].map(([key, versions]) => {
    const bad = versions.find((v) => needsPerson(v.status));
    const waiting = versions.find((v) => v.status === "publishing") ?? versions.find((v) => v.status === "scheduled");
    const lead = bad ?? waiting ?? versions[0];
    const { title, text, parts } = lead.content;
    return { key, postId: lead.postId, title: nameOf({ title: lead.postTitle, body: title || text || parts[0] }), at: momentOf(lead), day: dayKey(momentOf(lead), tz), versions, state: bad ? "attention" as const : waiting ? "scheduled" as const : "published" as const, word: STATUS[lead.status] };
  }).sort((a, b) => a.at.localeCompare(b.at));
}
const movable = (e: Entry) => e.versions.every((v) => v.status === "scheduled");

const Stack = ({ e }: { e: Entry }) => (
  <span className="stackd" role="img" aria-label={e.versions.map((v) => v.platformName).join(", ")}>{e.versions.slice(0, 5).map((v) => <Glyph key={v.id} id={v.platform} name={v.platformName} />)}{e.versions.length > 5 && <span className="glyph">+{e.versions.length - 5}</span>}</span>
);

export function Calendar({ view, date, today, days, items, timezone, platform, platforms }: { view: View; date: string; today: string; days: string[]; items: Version[]; timezone: string; platform?: string; platforms: { id: string; name: string }[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const entries = group(items, timezone);
  const shown = entries.find((e) => e.key === open);

  const href = (o: { view?: View; date?: string; platform?: string }) => {
    const n = { view, date, platform, ...o };
    return `/calendar?${new URLSearchParams({ view: n.view, date: n.date, ...(n.platform ? { platform: n.platform } : {}) })}`;
  };
  const step = (by: number) => href({ date: view === "month" ? addMonths(date, by) : addDays(date, by * (view === "week" ? 7 : 1)) });
  const [y, m] = date.split("-").map(Number);
  const last = days.at(-1)!;
  const short = (k: string) => `${Number(k.slice(8))} ${MONTHS[Number(k.slice(5, 7)) - 1].slice(0, 3)}`;
  const heading = view === "month" ? `${MONTHS[m - 1]} ${y}` : view === "week" ? `${short(days[0])} to ${short(last)} ${last.slice(0, 4)}` : dayName(date);

  const reschedule = (e: Entry, at: string) => run("move", async () => {
    const r = await api<{ scheduled: Version[]; failed: { reason: string }[] }>("POST", `/posts/${e.postId}/schedule`, { versionIds: e.versions.map((v) => v.id), mode: "at", at });
    r.failed.forEach((f) => toast(f.reason, true));
    if (r.scheduled.length) toast(`Moved to ${when(r.scheduled[0].scheduledAt!, timezone)}.`);
    setOpen(null);
    router.refresh();
  });
  const drop = (ev: DragEvent, day: string) => {
    ev.preventDefault();
    setOver(null);
    const e = entries.find((x) => x.key === ev.dataTransfer.getData("text/plain"));
    if (e && movable(e) && e.day !== day) reschedule(e, `${day}T${clock(e.at, timezone)}`);
  };

  const drag = (e: Entry) => ({ draggable: movable(e) && !busy, onDragStart: (ev: DragEvent) => { ev.dataTransfer.setData("text/plain", e.key); ev.dataTransfer.effectAllowed = "move"; } });
  const card = (e: Entry) => (
    <button key={e.key} className={`entry t-${e.state}`} onClick={() => setOpen(e.key)} {...drag(e)}>
      <span className="name clip">{e.title}</span><Stack e={e} />
      <span className="last"><span>{clock(e.at, timezone)}</span><span>{e.word}</span></span>
    </button>
  );
  const slim = (e: Entry) => <button key={e.key} className={`entry slim t-${e.state}`} aria-label={`${clock(e.at, timezone)}, ${e.title}, ${e.word}`} onClick={() => setOpen(e.key)} {...drag(e)}><span>{clock(e.at, timezone)}</span><span className="clip">{e.title}</span></button>;
  const inside = (list: Entry[]) => {
    if (view === "week" || list.length < 2) return list.map(card);
    const room = list.length > 3 ? 2 : 3;
    return [...list.slice(0, room).map(slim), ...(list.length > room ? [<Link key="more" className="overflow" href={href({ view: "day", date: list[0].day })}>{list.length - room} more</Link>] : [])];
  };

  const agendaDays = view === "day" ? [date] : days.filter((d) => entries.some((e) => e.day === d) && (view !== "month" || d.slice(0, 7) === date.slice(0, 7)));
  const agenda = (small: boolean) => (
    <div className={`agenda${small ? " small" : ""}`}>
      {agendaDays.map((d) => {
        const list = entries.filter((e) => e.day === d);
        return (
          <section className="section" key={d}>
            {small && view !== "day" && <h3>{dayName(d)}</h3>}
            {list.length ? <ul>{list.map((e) => <li key={e.key}><button className={`entry t-${e.state}`} onClick={() => setOpen(e.key)}><span>{clock(e.at, timezone)}</span><span><span className="name">{e.title}</span><br /><span className="muted">{e.word}</span></span><Stack e={e} /></button></li>)}</ul>
              : <p className="empty">Nothing on this day. <Link className="link" href={`/create?on=${d}`}>Write something for it</Link></p>}
          </section>
        );
      })}
      {!agendaDays.length && <p className="empty">Nothing here yet. <Link className="link" href="/create">Write a post</Link></p>}
    </div>
  );

  return (
    <>
      <div className="head"><h1>Calendar</h1><Link className="btn primary" href={view === "day" && date >= today ? `/create?on=${date}` : "/create"}>New post</Link></div>
      <div className="cal" aria-busy={!!busy}>
        <div className="cal-bar">
          <div className="actions" style={{ flexWrap: "nowrap" }}>
            <Link className="btn icon" aria-label={`Previous ${view}`} href={step(-1)}><Icon name="left" size={16} /></Link>
            <Link className="btn icon" aria-label={`Next ${view}`} href={step(1)}><Icon name="right" size={16} /></Link>
            <Link className="btn ghost" href={href({ date: today })}>Today</Link>
          </div>
          <h2 aria-live="polite">{heading}</h2>
          <nav className="switch" aria-label="View">{(["month", "week", "day"] as const).map((v) => <Link key={v} href={href({ view: v })} aria-current={v === view ? "true" : undefined}>{v[0].toUpperCase() + v.slice(1)}</Link>)}</nav>
        </div>
        {view !== "day" && (
          <div className={`month ${view}`}>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => <div className="dow" key={d}>{WEEKDAYS[d].slice(0, 3)}</div>)}
            {days.map((d) => {
              const list = entries.filter((e) => e.day === d);
              const tint = view === "month" && list.length === 1 ? ` t-${list[0].state}` : "";
              return (
                <div key={d} className={`day${tint}${view === "month" && d.slice(0, 7) !== date.slice(0, 7) ? " other" : ""}${d === today ? " today" : ""}${over === d ? " over" : ""}`}
                  onDragOver={(ev) => { if (d >= today) { ev.preventDefault(); if (over !== d) setOver(d); } }} onDragLeave={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) setOver(null); }} onDrop={(ev) => drop(ev, d)}>
                  <div className="n"><Link href={href({ view: "day", date: d })} aria-label={`${dayName(d)}${d === today ? ", today" : ""}`}>{Number(d.slice(8))}</Link>{d >= today && <Link className="add" href={`/create?on=${d}`} aria-label={`Write a post for ${dayName(d)}`}><Icon name="plus" size={16} /></Link>}</div>
                  <div className="entries">{inside(list)}</div>
                </div>
              );
            })}
          </div>
        )}
        {agenda(view !== "day")}
        <div className="cal-foot">
          <div className="key"><span className="t-scheduled"><i />Scheduled</span><span className="t-published"><i />Published</span><span className="t-attention"><i />Needs you</span></div>
          <label className="filters"><span className="muted">Show</span><select value={platform ?? ""} onChange={(e) => router.push(href({ platform: e.target.value || undefined }))}><option value="">All platforms</option>{platforms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        </div>
      </div>
      <p className="muted">Times are in {timezone.replaceAll("_", " ")}. {view === "day" ? "Open a scheduled post to change its time." : "Drag a scheduled post to another day, or open it to pick an exact time."}</p>
      {shown && <EntryDialog key={shown.key} e={shown} timezone={timezone} busy={busy} onClose={() => setOpen(null)} onMove={(at) => reschedule(shown, at)}
        onUnschedule={() => run("off", async () => { for (const v of shown.versions.filter((x) => x.status === "scheduled")) await api("POST", `/versions/${v.id}/unschedule`); toast("Back in your drafts."); setOpen(null); router.refresh(); })} />}
    </>
  );
}

function EntryDialog({ e, timezone, busy, onClose, onMove, onUnschedule }: { e: Entry; timezone: string; busy: string | null; onClose: () => void; onMove: (at: string) => void; onUnschedule: () => void }) {
  const [at, setAt] = useState(localInput(e.at, timezone));
  return (
    <Dialog title={e.title} onClose={onClose}>
      <p className="muted">{when(e.at, timezone)}</p>
      <ul className="rows">{e.versions.map((v) => (
        <li key={v.id}><Link className="row" href={`/create/${v.postId}?version=${v.id}`}><Glyph id={v.platform} name={v.platformName} /><span className="grow"><span className="title">{v.platformName}</span> <span className="muted">{v.account?.handle}</span></span><span className={`meta${needsPerson(v.status) ? " alert" : ""}`}>{STATUS[v.status]}</span></Link></li>
      ))}</ul>
      {movable(e) && (
        <form className="field" onSubmit={(ev) => { ev.preventDefault(); onMove(at); }}>
          <label htmlFor="move">Move to</label>
          <div className="inline"><input id="move" type="datetime-local" required value={at} onChange={(ev) => setAt(ev.target.value)} /><button className="btn" disabled={!!busy || at === localInput(e.at, timezone)}>{busy === "move" ? "Moving…" : "Move"}</button></div>
        </form>
      )}
      <div className="foot">{movable(e) && <button className="btn ghost" disabled={!!busy} onClick={onUnschedule}>Take off the schedule</button>}<Link className="btn primary" href={`/create/${e.postId}`}>Open post</Link></div>
    </Dialog>
  );
}
