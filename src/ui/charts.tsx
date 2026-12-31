"use client";
import { useEffect, useRef, useState } from "react";
import { compact, dayText, percent, WEEKDAYS } from "./format";
import { Glyph } from "./icons";
import type { Overview } from "./types";

/** The width a chart has to draw in. */
function useWidth() {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const seen = new ResizeObserver(([e]) => setWidth(Math.max(e.contentRect.width, 120)));
    if (box.current) seen.observe(box.current);
    return () => seen.disconnect();
  }, []);
  return [box, width] as const;
}

const BARS = 180;
/** New views for each day. The best day is darker. Point at a bar, or use the arrow keys, to read it. */
export function ViewsPerDay({ days }: { days: { day: string; views: number }[] }) {
  const [box, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const most = Math.max(...days.map((d) => d.views), 1);
  const step = width / days.length;
  const bar = Math.max(1, Math.min(24, step - (step > 4 ? 2 : .5)));
  const x = (i: number) => i * step + (step - bar) / 2;
  const h = (n: number) => (n ? Math.max(2, (n / most) * (BARS - 20)) : 0);
  const best = days.findIndex((d) => d.views === most);
  return (
    <div className="chart" ref={box}>
      <svg height={BARS} viewBox={`0 0 ${width} ${BARS}`} role="img" tabIndex={0} aria-label={`Impressions per day. The most was ${compact(most)} on ${dayText(days[Math.max(best, 0)].day)}. Use the arrow keys to read each day.`}
        onPointerMove={(e) => setAt(Math.min(days.length - 1, Math.max(0, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / step))))} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => { const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (d) { e.preventDefault(); setAt((n) => Math.min(days.length - 1, Math.max(0, (n ?? (d > 0 ? -1 : days.length)) + d))); } }}>
        <line x1="0" x2={width} y1={BARS - .5} y2={BARS - .5} stroke="var(--border)" />
        {days.map((d, i) => { const [t, r] = [h(d.views), Math.min(4, bar / 2, h(d.views))]; return t > 0 && <path key={d.day} d={`M${x(i)},${BARS} v${-(t - r)} q0,${-r} ${r},${-r} h${bar - 2 * r} q${r},0 ${r},${r} v${t - r} z`} fill={i === best || i === at ? "var(--chart-1)" : "var(--chart-muted)"} />; })}
      </svg>
      {at !== null && <div className="tip" role="status" style={{ left: Math.min(width - 60, Math.max(60, x(at) + bar / 2)), top: -8 }}><strong style={{ fontWeight: 500 }}>{compact(days[at].views)}</strong> {dayText(days[at].day)}</div>}
      <div className="between meta" style={{ paddingTop: 8 }}><span>{dayText(days[0].day)}</span><span>{dayText(days[Math.floor(days.length / 2)].day)}</span><span>{dayText(days.at(-1)!.day)}</span></div>
    </div>
  );
}

const TALL = 120;
/** One score at every check, oldest first. Point at the line, or use the arrow keys, to read it. */
export function ScoreLine({ points }: { points: { value: number; name: string }[] }) {
  const [box, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const last = points.length - 1, low = Math.max(0, Math.floor((Math.min(...points.map((p) => p.value)) - 10) / 10) * 10);
  const x = (i: number) => 5 + (i / last) * (width - 10), y = (v: number) => 8 + (1 - (v - low) / (100 - low)) * (TALL - 16);
  const move = (n: number) => setAt(Math.min(last, Math.max(0, n)));
  return (
    <div className="chart" ref={box}>
      <svg height={TALL} viewBox={`0 0 ${width} ${TALL}`} role="img" tabIndex={0} aria-label={`Score over time: ${points[0].value} on ${points[0].name}, ${points[last].value} on ${points[last].name}. Use the arrow keys to read each check.`}
        onPointerMove={(e) => move(Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left - 5) / (width - 10)) * last))} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => { const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (d) { e.preventDefault(); move((at ?? (d > 0 ? -1 : last + 1)) + d); } }}>
        <line x1="0" x2={width} y1={TALL - .5} y2={TALL - .5} stroke="var(--border)" />
        <polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} fill="none" stroke="var(--chart-1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(at ?? last)} cy={y(points[at ?? last].value)} r="4" fill="var(--chart-1)" stroke="var(--bg-base)" strokeWidth="2" />
      </svg>
      {at !== null && <div className="tip" role="status" style={{ left: Math.min(width - 50, Math.max(50, x(at))), top: -24 }}><strong style={{ fontWeight: 500 }}>{points[at].value}</strong> {points[at].name}</div>}
      <div className="between meta" style={{ paddingTop: 8 }}><span>{points[0].name}</span>{points[0].name !== points[last].name && <span>{points[last].name}</span>}</div>
    </div>
  );
}

const BANDS = ["Early", "Morning", "Midday", "Evening"];
const HOURS = ["before 9:00", "9:00 to 12:00", "12:00 to 17:00", "after 17:00"];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
/** How each part of the week did against this workspace's own average. */
export function BestTimes({ times }: { times: Overview["times"] }) {
  const [at, setAt] = useState<string | null>(null);
  const top = Math.max(...times.cells.map((c) => c.score), 0);
  // Four steps of one colour, faint to strong. Parts of the week without a post keep the empty colour.
  const shade = (score: number) => 1 + Math.min(3, Math.floor((score / (top || 1)) * 4));
  const says = (w: number, b: number) => { const c = times.cells.find((x) => x.weekday === w && x.band === b); return `${WEEKDAYS[w]}, ${HOURS[b]}: ${c ? `${c.posts} ${c.posts === 1 ? "post" : "posts"}, ${c.score >= 1 ? `${Math.round((c.score - 1) * 100)}% above` : `${Math.round((1 - c.score) * 100)}% below`} your average` : "no posts yet"}`; };
  return (
    <div className="section" onPointerLeave={() => setAt(null)}>
      <div className="heat" role="table" aria-label="Engagement by day and time" style={{ gridTemplateColumns: "40px repeat(4, 1fr)" }}>
        <span role="row" style={{ display: "contents" }}><span role="columnheader" aria-label="Day" />{BANDS.map((b) => <span role="columnheader" key={b}>{b}</span>)}</span>
        {WEEK.map((w) => <span role="row" key={w} style={{ display: "contents" }}><span role="rowheader">{WEEKDAYS[w].slice(0, 3)}</span>{BANDS.map((_, b) => {
          const c = times.cells.find((x) => x.weekday === w && x.band === b);
          return <span role="cell" key={b} className="cell" aria-label={says(w, b)} onPointerEnter={() => setAt(says(w, b))} style={{ background: `var(--heat-${c ? shade(c.score) : 0})` }} />;
        })}</span>)}
      </div>
      <p className="meta" style={{ minHeight: 36 }}>{at ?? (times.best ? <>Your best slot: <b style={{ fontWeight: 500, color: "var(--text-primary)" }}>{WEEKDAYS[times.best.weekday]}, {HOURS[times.best.band]}</b></> : "No time stands out yet.")}</p>
    </div>
  );
}

const none = (waiting: boolean) => <span className="muted">{waiting ? "Not yet" : "Not shared"}</span>;
export function ByChannel({ rows }: { rows: { id: string; name: string; posts: number; impressions: number | null; engagementRate: number | null; waiting: boolean }[] }) {
  const most = Math.max(...rows.map((r) => r.impressions ?? 0), 1);
  return (
    <div className="table" tabIndex={0} role="region" aria-label="By channel"><table style={{ minWidth: 560 }}>
      <thead><tr><th>Channel</th><th className="n">Posts</th><th style={{ width: "36%" }}>Impressions</th><th className="n"><span className="sr">Impressions</span></th><th className="n">Engagement</th></tr></thead>
      <tbody>{[...rows].sort((a, b) => (b.impressions ?? -1) - (a.impressions ?? -1)).map((r) => (
        <tr key={r.id}><td><span className="actions"><Glyph id={r.id} name={r.name} size="s" />{r.name}</span></td><td className="n">{r.posts}</td>
          <td>{r.impressions === null ? null : <div className="meter" aria-hidden><i style={{ width: `${(r.impressions / most) * 100}%` }} /></div>}</td><td className="n">{r.impressions === null ? none(r.waiting) : compact(r.impressions)}</td><td className="n">{r.engagementRate === null ? none(r.waiting) : percent(r.engagementRate)}</td></tr>
      ))}</tbody>
    </table></div>
  );
}

/** Saves rows as a file that opens in any spreadsheet. */
export function Export({ name, rows }: { name: string; rows: (string | number | null)[][] }) {
  const cell = (v: string | number | null) => {
    if (typeof v !== "string") return v ?? "";
    // A leading =, +, - or @ would run as a formula when the file is opened.
    return `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
  };
  return <button type="button" className="btn" disabled={rows.length < 2} onClick={() => {
    const url = URL.createObjectURL(new Blob(["\ufeff", rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: `${name}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }}>Export CSV</button>;
}

type Account = { accountId: string; name: string; platform: string; handle: string; current: number; change: number; series: { day: string; followers: number }[] };
export const Followers = ({ accounts }: { accounts: Account[] }) => <div className="grid">{accounts.map((a) => <FollowerCard key={a.accountId} a={a} />)}</div>;

const H = 120;

function FollowerCard({ a }: { a: Account }) {
  const [box, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const s = a.series;
  const [low, high] = [Math.min(...s.map((p) => p.followers)), Math.max(...s.map((p) => p.followers))];
  const span = high - low || 1;
  // Placed by date, so a missing day leaves a gap instead of squeezing the line.
  const [start, end] = [Date.parse(s[0].day), Date.parse(s.at(-1)!.day)];
  const x = (i: number) => 6 + ((Date.parse(s[i].day) - start) / (end - start || 1)) * (width - 12);
  const y = (n: number) => 10 + (1 - (n - low) / span) * (H - 20);
  const nearest = (px: number) => s.reduce((best, _, i) => (Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best), 0);
  const point = at ?? s.length - 1;
  return (
    <figure className="card">
      <figcaption><span className="actions"><Glyph id={a.platform} name={a.name} /><span>{a.name} <span className="muted">{a.handle}</span></span></span></figcaption>
      <div><b style={{ fontSize: "var(--t-title)", fontWeight: 500 }}>{compact(a.current)}</b> <span className="muted">{a.change === 0 ? "no change" : `${a.change > 0 ? "+" : "−"}${compact(Math.abs(a.change))}`} since {dayText(s[0].day)}</span></div>
      {s.length < 2 ? <p className="muted">The line starts once there are two days to compare.</p> : (
        <div className="chart" ref={box}>
          <svg height={H} viewBox={`0 0 ${width} ${H}`} role="img" tabIndex={0} aria-label={`${a.name} followers from ${low} to ${high}. Use the arrow keys to read each day.`}
            onPointerMove={(e) => setAt(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left))} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
            onKeyDown={(e) => { const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (d) { e.preventDefault(); setAt(Math.min(s.length - 1, Math.max(0, point + d))); } }}>
            <line x1="0" x2={width} y1={H - 10} y2={H - 10} stroke="var(--border)" /><line x1="0" x2={width} y1={10} y2={10} stroke="var(--chart-grid)" />
            {at !== null && <line x1={x(at)} x2={x(at)} y1="0" y2={H - 10} stroke="var(--text-secondary)" />}
            <polyline points={s.map((p, i) => `${x(i)},${y(p.followers)}`).join(" ")} fill="none" stroke="var(--chart-1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={x(point)} cy={y(s[point].followers)} r="4" fill="var(--chart-1)" stroke="var(--bg-surface)" strokeWidth="2" />
          </svg>
          {at !== null && <div className="tip" role="status" style={{ left: Math.min(width - 56, Math.max(56, x(at))), top: -34 }}><strong style={{ fontWeight: 500 }}>{compact(s[at].followers)}</strong> {dayText(s[at].day)}</div>}
          <div className="between meta"><span>{dayText(s[0].day)}</span><span>{compact(low)} to {compact(high)}</span><span>{dayText(s.at(-1)!.day)}</span></div>
        </div>
      )}
    </figure>
  );
}
