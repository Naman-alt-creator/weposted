"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "./api";
import { Confirm, Dialog, useAction, useToast } from "./feedback";
import { addDays, clock, date, dayKey, dayName, dayText, localInput, plural, when } from "./format";
import { Head } from "./head";
import { Glyph, Icon } from "./icons";
import { State } from "./state";
import { AskSomeone, Said } from "./approval-links";
import type { Version, Week, WeekApproval } from "./types";
import { WeekTabs } from "./week-tabs";

type Planned = Week["posts"][number];
const and = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);
const waiting = (p: Planned) => p.versions.some((v) => v.status === "draft");

/** One week to read through, change and approve in one go. */
export function WeekPage({ week }: { week: Week }) {
  const [approving, setApproving] = useState(false);
  const [asking, setAsking] = useState(false);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const { state, posts, timezone } = week;
  // The posts are written on the server, so look again until they're done.
  useEffect(() => {
    if (state !== "writing") return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [state, router]);

  const plan = (key = "plan") => run(key, async () => { await api("POST", "/week/plan", { week: week.week }); router.refresh(); });
  const open = posts.filter(waiting);
  const failed = posts.filter((p) => p.status === "failed");
  const approve = open.length > 0 && state === "ready" && <button type="button" className="btn primary" onClick={() => setApproving(true)}>Approve {plural(open.length, "post")}</button>;
  return (
    <>
      <Head title="Week" meta={`${dayText(week.week)} – ${dayText(week.ends)}`}>
        <WeekTabs week={week.week} current={week.current} />
        {open.length > 0 && state === "ready" && <button type="button" className="btn for-approval" onClick={() => setAsking(true)}>Ask for approval</button>}
        {approve}
      </Head>
      <div className="page mid"><div className="stack">
        {state === "none" && <Start week={week} busy={!!busy} plan={() => plan()} />}
        {state === "failed" && !posts.length && <div className="empty"><b>This week couldn&apos;t be planned</b><p>{week.note}</p><div className="actions"><Link className="btn" href="/strategy">Open the strategy</Link><button type="button" className="btn primary" disabled={!!busy} onClick={() => plan()}>{busy ? "Starting…" : "Try again"}</button></div></div>}
        {state === "writing" && <p className="note" role="status"><b>{posts.length ? `Writing your week: ${posts.filter((p) => p.status === "written").length} of ${posts.length} done` : "Choosing what to write about"}</b>This takes a few minutes. You can leave this page. You&apos;ll find a notification here when it&apos;s ready.</p>}
        {state !== "writing" && failed.length > 0 && <div className="banner failed"><div><b>{plural(failed.length, "post")} couldn&apos;t be finished</b><br /><span className="muted">{failed[0].error}</span></div><button type="button" className="btn small" disabled={!!busy} onClick={() => plan("retry")}>{busy === "retry" ? "Starting…" : "Try again"}</button></div>}
        {posts.length > 0 && week.note && <p className="note">{week.note}</p>}
        {state === "approved" && <p className="note"><b>This week is approved</b><span>Everything goes out at the times below. Change or stop a post in the <Link className="link" href="/calendar?view=list">calendar</Link>.</span></p>}
        {posts.length > 0 && <div className="section" style={{ gap: 16 }}>{posts.map((p) => <Item key={p.id} post={p} timezone={timezone} />)}</div>}
        {open.length > 1 && approve && <div className="between"><p className="meta">Times are in {timezone.replaceAll("_", " ")}. Nothing goes out until you approve.</p>{approve}</div>}
        {!week.needs && <AutoPlan on={week.autoPlan} />}
      </div></div>
      {asking && <AskSomeone postIds={open.flatMap((p) => p.postId ?? [])} title={`Posts for ${dayText(week.week)} – ${dayText(week.ends)}`} onClose={() => setAsking(false)} />}
      {approving && <Approve week={week} open={open} onClose={() => setApproving(false)} onDone={(r) => {
        toast(`${plural(r.posts, "post")} approved.${r.moved.length ? ` ${r.moved.map((m) => `One moved to ${when(m.at, timezone)} because its time had passed.`).join(" ")}` : ""}`);
        r.failed.forEach((f) => toast(f.reason, true));
        router.refresh();
      }} />}
    </>
  );
}

function Start({ week, busy, plan }: { week: Week; busy: boolean; plan: () => void }) {
  const go = {
    strategy: ["Start with a strategy", "Add your website and WePosted drafts who you're for and what to talk about. Your weeks are planned from that.", "/strategy", "Make a strategy"],
    approval: ["Approve your strategy first", "Your weeks are planned from it, so read it through and change what's off.", "/strategy", "Open the strategy"],
    channel: ["Connect a channel first", "WePosted writes each post for the channels you've connected.", "/channels", "Connect a channel"],
  } as const;
  if (week.needs) { const [title, text, href, label] = go[week.needs]; return <div className="empty"><b>{title}</b><p>{text}</p><Link className="btn primary" href={href}>{label}</Link></div>; }
  const times = week.openTimes;
  if (!times.length) return <div className="empty"><b>No posting times left this week</b><p>{week.week === week.current ? "The days are over, or already have a post." : "Every day already has a post."}</p>{week.week === week.current && <Link className="btn" href={`/week?week=${addDays(week.current, 7)}`}>Go to next week</Link>}</div>;
  const clocks = new Set(times.map((t) => clock(t, week.timezone)));
  const slots = clocks.size === 1 ? `${and(times.map((t) => date(t, week.timezone)))} at ${[...clocks][0]}` : and(times.map((t) => when(t, week.timezone)));
  return (
    <div className="empty"><b>Nothing planned yet</b>
      <p>WePosted picks {plural(times.length, "idea")} from your strategy and writes {times.length === 1 ? "it" : "them"} for {and(week.channels.map((c) => c.name))}. {times.length === 1 ? "It goes" : "They go"} out on {slots}, once you&apos;ve read and approved {times.length === 1 ? "it" : "them"}.{week.provenTimes && " Some of these times are when your earlier posts did best."}</p>
      <button type="button" className="btn primary" disabled={busy} onClick={plan}>{busy ? "Starting…" : "Plan my week"}</button>
    </div>
  );
}

const words = (v: Version) => [v.content.title, v.content.parts.length ? v.content.parts.join("\n\n") : v.content.text].filter(Boolean).join("\n\n");

/** One post: when it goes out, and exactly what it says on each channel. */
function Item({ post: p, timezone }: { post: Planned; timezone: string }) {
  const [tab, setTab] = useState(0);
  const [all, setAll] = useState(false);
  const [moving, setMoving] = useState(false);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const v = p.versions[tab] ?? p.versions[0];
  const at = localInput(p.at, timezone);
  const [to, setTo] = useState(at);
  const day = dayName(dayKey(p.at, timezone));
  const settled = p.versions.some((x) => x.status !== "draft");
  const text = v ? words(v) : "";
  const long = text.length > 420 || text.split("\n").length > 9;
  const checks = [...p.notes, ...(v?.issues ?? [])];
  return (
    <article className="card" aria-label={`${day}: ${p.title}`}>
      <div className="between">
        <span className="actions"><b>{day}, {clock(p.at, timezone)}</b>{p.topic && <span className="tag plain">{p.topic}</span>}{v && v.status !== "draft" && <State status={v.status} />}</span>
        {p.versions.length > 1
          ? <div className="seg" role="group" aria-label="Channel">{p.versions.map((x, i) => <button key={x.id} type="button" aria-pressed={x === v} aria-label={x.platformName} title={x.platformName} onClick={() => setTab(i)}><Glyph id={x.platform} name={x.platformName} bare />{x.issues.some((i) => i.level === "block") && <span className="err" aria-label="needs a fix">!</span>}</button>)}</div>
          : v && <Glyph id={v.platform} name={v.platformName} />}
      </div>
      {v ? <div><p style={{ maxWidth: "72ch" }} className={`prose${long && !all ? " fold" : ""}`}>{text}</p>{long && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? "Show less" : "Read all of it"}</button>}</div>
        : <p className="muted">{p.title}{p.status === "writing" ? " · Writing…" : ""}</p>}
      {p.status === "held" && <p><span className="tag plain warn">Set aside by the editor</span> <span className="muted">{p.error}</span></p>}
      {v && <Said v={v} />}
      {v && checks.length > 0 && <ul className="issues">{checks.map((i, n) => <li key={n} className={i.level === "block" ? "err" : "warn"}>{i.message}</li>)}</ul>}
      {!settled && p.status !== "writing" && <div className="actions">
        {p.status === "held" && <button type="button" className="btn small" disabled={!!busy} onClick={() => run("use", async () => { await api("POST", "/feed/use", { id: `post:${p.id}` }); router.refresh(); })}>{busy === "use" ? "Starting…" : "Use it anyway"}</button>}
        {p.postId && <Link className="btn small" href={`/compose/${p.postId}${v ? `?version=${v.id}` : ""}`}>Edit</Link>}
        <button type="button" className="btn small" onClick={() => { setTo(at); setMoving(true); }}>Change the time</button>
        <button type="button" className="btn ghost small" disabled={!!busy} onClick={() => run("remove", async () => { await api("DELETE", `/week/posts/${p.id}`); toast(p.postId ? "Taken out of the week. The text is in your drafts." : "Taken out of the week."); router.refresh(); })}>{busy === "remove" ? "Removing…" : "Remove"}</button>
      </div>}
      {settled && p.postId && <div className="actions"><Link className="btn small" href={`/compose/${p.postId}${v ? `?version=${v.id}` : ""}`}>Open</Link></div>}
      {moving && <Dialog title="Change the time" onClose={() => setMoving(false)}>
        <input type="datetime-local" aria-label={`Date and time in ${timezone}`} value={to} onChange={(e) => setTo(e.target.value)} /><p className="muted">Times are in {timezone.replaceAll("_", " ")}.</p>
        <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button type="button" className="btn primary" disabled={!!busy || !to || to === at} onClick={() => run("move", async () => { await api("PATCH", `/week/posts/${p.id}`, { at: to }); setMoving(false); router.refresh(); })}>{busy === "move" ? "Moving…" : "Move"}</button></div>
      </Dialog>}
    </article>
  );
}

function Approve({ week, open, onClose, onDone }: { week: Week; open: Planned[]; onClose: () => void; onDone: (r: WeekApproval) => void }) {
  const drafts = open.flatMap((p) => p.versions.filter((v) => v.status === "draft"));
  const blocked = drafts.filter((v) => !v.ready);
  const checks = open.reduce((n, p) => n + p.notes.length, 0) + drafts.reduce((n, v) => n + v.issues.filter((i) => i.level === "warn").length, 0);
  return <Confirm title={`Approve ${plural(open.length, "post")}?`} confirm="Approve" onClose={onClose}
    body={<div className="section">
      <ul className="rows">{open.map((p) => <li key={p.id} className="row"><span className="grow clip">{p.title}</span><span className="meta">{when(p.at, week.timezone)}</span></li>)}</ul>
      <p>They go out on {and([...new Set(drafts.filter((v) => v.ready).map((v) => v.platformName))])} at these times. You can still change or stop each one in the calendar.</p>
      {blocked.length > 0 && <p className="err">{plural(blocked.length, "version")} for {and([...new Set(blocked.map((v) => v.platformName))])} can&apos;t go out yet and will stay here for you to fix.</p>}
      {checks > 0 && <p className="warn">{plural(checks, "note")} to check {checks === 1 ? "is" : "are"} still open in this week.</p>}
    </div>}
    action={async () => onDone(await api<WeekApproval>("POST", "/week/approve", { week: week.week }))} />;
}

function AutoPlan({ on }: { on: boolean }) {
  const [value, setValue] = useState(on);
  const { busy, run } = useAction();
  return (
    <label className="check" style={{ alignItems: "flex-start" }}><input type="checkbox" style={{ marginTop: 3 }} checked={value} disabled={!!busy} onChange={(e) => { const to = e.target.checked; setValue(to); run("auto", async () => { try { await api("PATCH", "/workspace", { autoPlan: to }); } catch (x) { setValue(!to); throw x; } }); }} />
      <span>Write new posts every day<br /><span className="meta">Your agents fill the free days of the coming week and put the drafts in the Agents Feed. They stop while five are waiting for you.</span></span></label>
  );
}
