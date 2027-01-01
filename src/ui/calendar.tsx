"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type DragEvent } from "react";
import { api } from "./api";
import { Dialog, useAction, useToast } from "./feedback";
import { addDays, addMonths, clock, dayKey, dayName, localInput, MONTHS, nameOf, needsPerson, STATUS, when, WEEKDAYS } from "./format";
import { Head } from "./head";
import { Glyph, Icon } from "./icons";
import { Menu } from "./menu";
import { State } from "./state";
import type { Version } from "./types";

export type View = "month" | "week";
/** One post at one moment, with every platform it goes to then. */
type Entry = { key: string; postId: string; title: string; at: string; day: string; versions: Version[]; status: string };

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
    return { key, postId: lead.postId, title: nameOf({ title: lead.postTitle, body: title || text || parts[0] }), at: momentOf(lead), day: dayKey(momentOf(lead), tz), versions, status: lead.status };
  }).sort((a, b) => a.at.localeCompare(b.at));
}
const movable = (e: Entry) => e.versions.every((v) => v.status === "scheduled");

const Marks = ({ e }: { e: Entry }) => (
  <span className="glyphs" role="img" aria-label={e.versions.map((v) => v.platformName).join(", ")}>{e.versions.slice(0, 4).map((v) => <Glyph key={v.id} id={v.platform} name={v.platformName} bare />)}{e.versions.length > 4 && <span className="meta">+{e.versions.length - 4}</span>}</span>
);

/** Week, month or list, keeping the day and the channel. */
export function CalendarViews({ view, date, platform }: { view: View | "list"; date?: string; platform?: string }) {
  const href = (v: string) => `/calendar?${new URLSearchParams({ view: v, ...(date ? { date } : {}), ...(platform ? { platform } : {}) })}`;
  return <nav className="seg" aria-label="View">{([["week", "Week"], ["month", "Month"], ["list", "List"]] as const).map(([v, name]) => <Link key={v} href={href(v)} aria-current={v === view ? "true" : undefined}>{name}</Link>)}</nav>;
}

export function Calendar({ view, date, today, days, items, timezone, platform, platforms }: { view: View; date: string; today: string; days: string[]; items: Version[]; timezone: string; platform?: string; platforms: { id: string; name: string; connected?: boolean }[] }) {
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
  const step = (by: number) => href({ date: view === "month" ? addMonths(date, by) : addDays(date, by * 7) });
  const [y, m] = date.split("-").map(Number);
  const last = days.at(-1)!;
  const short = (k: string) => `${Number(k.slice(8))} ${MONTHS[Number(k.slice(5, 7)) - 1].slice(0, 3)}`;
  const heading = view === "month" ? `${MONTHS[m - 1]} ${y}` : `${short(days[0])} to ${short(last)} ${last.slice(0, 4)}`;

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
    <button key={e.key} type="button" className={`entry${e.status === "failed" ? " failed" : ""}`} onClick={() => setOpen(e.key)} {...drag(e)}>
      <span className="top"><span className="num">{clock(e.at, timezone)}</span><Marks e={e} /></span>
      <span>{e.title}</span><State status={e.status} />
    </button>
  );
  const slim = (e: Entry) => <button key={e.key} type="button" className={`entry slim${e.status === "failed" ? " failed" : ""}`} title={e.title} aria-label={`${clock(e.at, timezone)}, ${e.title}, ${STATUS[e.status]}`} onClick={() => setOpen(e.key)} {...drag(e)}><Glyph id={e.versions[0].platform} name={e.versions[0].platformName} bare /><time className="num">{clock(e.at, timezone)}</time><span className="clip grow">{e.title}</span>{needsPerson(e.status) && <span className={e.status === "failed" ? "err" : "warn"} aria-hidden>●</span>}</button>;
  const inside = (list: Entry[]) => {
    if (view === "week") return list.map(card);
    const room = list.length > 3 ? 2 : 3;
    return [...list.slice(0, room).map(slim), ...(list.length > room ? [<Link key="more" className="more-link" href={href({ view: "week", date: list[0].day })}>{list.length - room} more</Link>] : [])];
  };
  const agendaDays = days.filter((d) => entries.some((e) => e.day === d) && (view !== "month" || d.slice(0, 7) === date.slice(0, 7)));
  const weekend = (d: string) => [0, 6].includes(new Date(`${d}T00:00Z`).getUTCDay());

  return (
    <>
      <Head title={<span aria-live="polite">{heading}</span>} meta={<span className="actions" style={{ gap: 4 }}>
        <Link className="btn icon small" aria-label={`Previous ${view}`} href={step(-1)}><Icon name="left" size={16} /></Link>
        <Link className="btn icon small" aria-label={`Next ${view}`} href={step(1)}><Icon name="right" size={16} /></Link>
        <Link className="btn small" href={href({ date: today })}>Today</Link></span>}>
        <Menu align="end" label={<>{platforms.find((p) => p.id === platform)?.name ?? "All channels"}<Icon name="down" size={14} /></>}>
          {[{ id: "", name: "All channels" }, ...platforms.filter((p) => p.connected || p.id === platform)].map((p) => <Link key={p.id} className="opt" aria-current={(platform ?? "") === p.id || undefined} href={href({ platform: p.id || undefined })}>{p.id && <Glyph id={p.id} name={p.name} bare />}{p.name}</Link>)}
        </Menu>
        <CalendarViews view={view} date={date} platform={platform} />
      </Head>
      <div className="page edge" aria-busy={!!busy}>
        <div className={`${view}-grid`}>
          {view === "month" && [1, 2, 3, 4, 5, 6, 0].map((d) => <div className="dow" key={d}>{WEEKDAYS[d].slice(0, 3)}</div>)}
          {days.map((d) => (
            <div key={d} className={`day${weekend(d) ? " off" : ""}${view === "month" && d.slice(0, 7) !== date.slice(0, 7) ? " other" : ""}${d === today ? " today" : ""}${over === d ? " over" : ""}`}
              onDragOver={(ev) => { if (d >= today) { ev.preventDefault(); if (over !== d) setOver(d); } }} onDragLeave={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) setOver(null); }} onDrop={(ev) => drop(ev, d)}>
              <header>{view === "week" ? <span>{dayName(d).slice(0, 3)} <b className="num">{Number(d.slice(8))}</b></span> : <Link className="num" href={href({ view: "week", date: d })} aria-label={`${dayName(d)}${d === today ? ", today" : ""}`}>{Number(d.slice(8))}</Link>}
                {d >= today && <Link className="plus" href={`/compose?on=${d}`} aria-label={`Write a post for ${dayName(d)}`}><Icon name="plus" size={16} /></Link>}</header>
              {inside(entries.filter((e) => e.day === d))}
            </div>
          ))}
        </div>
        {/* On a phone seven columns don't fit, so the same posts are listed day by day. */}
        <div className="agenda">
          {agendaDays.map((d) => <section className="section" key={d}><h2>{dayName(d)}</h2><ul>{entries.filter((e) => e.day === d).map((e) => <li key={e.key}>{card({ ...e })}</li>)}</ul></section>)}
          {!agendaDays.length && <div className="empty"><b>Nothing goes out in these days</b><p>Approve a post and it shows up here.</p><Link className="btn primary" href="/compose">Write a post</Link></div>}
        </div>
        <p className="meta">Times are in {timezone.replaceAll("_", " ")}. Drag an approved post to another day, or open it to pick an exact time.</p>
      </div>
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
        <li key={v.id}><Link className="row" href={`/compose/${v.postId}?version=${v.id}`}><Glyph id={v.platform} name={v.platformName} /><span className="grow">{v.platformName} <span className="muted">{v.account?.handle}</span></span><State status={v.status} /></Link></li>
      ))}</ul>
      {movable(e) && (
        <form className="field" onSubmit={(ev) => { ev.preventDefault(); onMove(at); }}>
          <label htmlFor="move">Move to</label>
          <div className="inline"><input id="move" type="datetime-local" required value={at} onChange={(ev) => setAt(ev.target.value)} /><button className="btn" disabled={!!busy || at === localInput(e.at, timezone)}>{busy === "move" ? "Moving…" : "Move"}</button></div>
        </form>
      )}
      <div className="foot">{movable(e) && <button className="btn" disabled={!!busy} onClick={onUnschedule}>Move back to drafts</button>}<Link className="btn primary" href={`/compose/${e.postId}`}>Open post</Link></div>
    </Dialog>
  );
}
