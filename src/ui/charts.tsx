"use client";
import { useEffect, useRef, useState } from "react";
import { compact, MONTHS, percent } from "./format";
import { Glyph } from "./icons";

type Row = { id: string; name: string; posts: number; impressions: number | null; engagements: number | null; engagementRate: number | null };
const METRICS = { engagementRate: "Engagement rate", engagements: "Engagement", impressions: "Views" } as const;

/** A table whose bars show one chosen number, so every value stays readable next to its bar. */
export function Comparison({ rows }: { rows: Row[] }) {
  const [metric, setMetric] = useState<keyof typeof METRICS>("engagementRate");
  const most = Math.max(...rows.map((r) => r[metric] ?? 0), 0);
  const sorted = [...rows].sort((a, b) => (b[metric] ?? -1) - (a[metric] ?? -1));
  return (
    <>
      <div className="switch" role="group" aria-label="Compare by" style={{ justifySelf: "start" }}>{(Object.keys(METRICS) as (keyof typeof METRICS)[]).map((m) => <button key={m} aria-pressed={m === metric} onClick={() => setMetric(m)}>{METRICS[m]}</button>)}</div>
      <div className="table" tabIndex={0} role="region" aria-label="Platforms compared"><table style={{ minWidth: 640 }}>
        <thead><tr><th>Platform</th><th style={{ width: "36%" }}>{METRICS[metric]}</th><th className="n">Posts</th><th className="n">Views</th><th className="n">Engagement</th><th className="n">Rate</th></tr></thead>
        <tbody>{sorted.map((r) => (
          <tr key={r.id}><td><span className="actions"><Glyph id={r.id} name={r.name} />{r.name}</span></td>
            <td>{r[metric] === null ? <span className="muted">Not reported</span> : <div className="meter" aria-hidden><i style={{ width: `${most ? (r[metric]! / most) * 100 : 0}%` }} /></div>}</td>
            <td className="n">{r.posts}</td><td className="n">{compact(r.impressions)}</td><td className="n">{compact(r.engagements)}</td><td className="n">{percent(r.engagementRate)}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

type Account = { accountId: string; name: string; platform: string; handle: string; current: number; change: number; series: { day: string; followers: number }[] };
export const Followers = ({ accounts }: { accounts: Account[] }) => <div className="charts">{accounts.map((a) => <FollowerCard key={a.accountId} a={a} />)}</div>;

const dayText = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)}`;
const H = 120;

function FollowerCard({ a }: { a: Account }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const seen = new ResizeObserver(([e]) => setWidth(Math.max(e.contentRect.width, 120)));
    if (box.current) seen.observe(box.current);
    return () => seen.disconnect();
  }, []);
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
    <figure className="card section">
      <figcaption className="actions" style={{ justifyContent: "space-between" }}><span className="actions"><Glyph id={a.platform} name={a.name} /><span>{a.name} <span className="muted">{a.handle}</span></span></span></figcaption>
      <div><b style={{ fontSize: 26, fontWeight: 400, letterSpacing: "-.012em" }}>{compact(a.current)}</b> <span className="muted">{a.change === 0 ? "no change" : `${a.change > 0 ? "+" : "−"}${compact(Math.abs(a.change))}`} since {dayText(s[0].day)}</span></div>
      {s.length < 2 ? <p className="muted">The line starts once there are two days to compare.</p> : (
        <div className="chart" ref={box}>
          <svg height={H} viewBox={`0 0 ${width} ${H}`} role="img" tabIndex={0} aria-label={`${a.name} followers from ${low} to ${high}. Use the arrow keys to read each day.`}
            onPointerMove={(e) => setAt(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left))} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
            onKeyDown={(e) => { const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (d) { e.preventDefault(); setAt(Math.min(s.length - 1, Math.max(0, point + d))); } }}>
            <line x1="0" x2={width} y1={H - 10} y2={H - 10} stroke="var(--color-stone)" /><line x1="0" x2={width} y1={10} y2={10} stroke="var(--color-linen)" />
            {at !== null && <line x1={x(at)} x2={x(at)} y1="0" y2={H - 10} stroke="var(--color-ash)" />}
            <polyline points={s.map((p, i) => `${x(i)},${y(p.followers)}`).join(" ")} fill="none" stroke="var(--color-verdant)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={x(point)} cy={y(s[point].followers)} r="4" fill="var(--color-verdant)" stroke="var(--color-bone)" strokeWidth="2" />
          </svg>
          {at !== null && <div className="tip" role="status" style={{ left: Math.min(width - 56, Math.max(56, x(at))), top: -34 }}><strong style={{ fontWeight: 500 }}>{compact(s[at].followers)}</strong> {dayText(s[at].day)}</div>}
          <div className="count muted" style={{ fontSize: 12 }}><span>{dayText(s[0].day)}</span><span>{compact(low)} to {compact(high)}</span><span>{dayText(s.at(-1)!.day)}</span></div>
        </div>
      )}
    </figure>
  );
}
