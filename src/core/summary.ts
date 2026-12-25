// How last week went, from what was really published and measured. No AI: every number here can be looked up.
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { getDb, rowsOf, schema } from "@/db";
import { platform } from "@/platforms";
import { postResult, publishedWithMetrics, totalsOf } from "./analytics";
import { changeOf } from "./change";
import { AppError } from "./errors";
import { notify } from "./notify";
import { addDays, dayKey, dayStart, monday, zoned } from "./time";
import { showWeek } from "./week";

const HOUR = 3600_000;
const v = schema.versions;

/** A finished week. Numbers are as they stood at noon on the Monday after, so two weeks can be compared fairly. */
export async function weekSummary(workspaceId: string, asked?: string, now = new Date()) {
  const db = await getDb();
  const [{ timezone: tz }] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
  const current = monday(dayKey(now, tz));
  const week = asked ? monday(asked) : addDays(current, -7);
  if (week >= current) throw new AppError("invalid", "That week isn't over yet.");
  const start = (n: number) => dayStart(addDays(week, n), tz);
  const read = (from: Date, to: Date) => publishedWithMetrics(workspaceId, from, to, new Date(+to + 12 * HOUR));
  const [rows, before, missed, lessons, coming] = await Promise.all([
    read(start(0), start(7)), read(start(-7), start(0)),
    db.select({ id: v.id }).from(v).where(and(eq(v.workspaceId, workspaceId), inArray(v.status, ["failed", "needs_action"]), gte(v.scheduledAt, start(0)), lt(v.scheduledAt, start(7)))),
    db.select({ rule: schema.lessons.rule }).from(schema.lessons).where(and(eq(schema.lessons.workspaceId, workspaceId), eq(schema.lessons.active, true), gte(schema.lessons.createdAt, start(0)), lt(schema.lessons.createdAt, start(7)))),
    showWeek(workspaceId, current, now),
  ]);
  const posts = rows.map((r) => ({ ...postResult(r), platformName: platform(r.v.platform).name, reports: platform(r.v.platform).metrics.length > 0 }));
  const measured = posts.filter((p) => p.impressions !== null || p.engagements !== null);
  // One post can't be the best of one.
  const best = measured.length > 1 ? [...measured].sort((a, b) => (b.engagements ?? -1) - (a.engagements ?? -1) || (b.impressions ?? -1) - (a.impressions ?? -1))[0] : null;
  return {
    week, ends: addDays(week, 6), current, timezone: tz, posts, best: best && (best.engagements || best.impressions) ? best.versionId : null,
    originals: new Set(rows.map((r) => r.v.postId)).size,
    totals: totalsOf(rows), previous: before.length ? totalsOf(before) : null,
    /** Channels that published but never tell apps how a post did. */
    silent: [...new Set(posts.filter((p) => !p.reports).map((p) => p.platformName))],
    missed: missed.length, learned: lessons.map((l) => l.rule), next: { state: coming.state, needs: coming.needs, posts: coming.posts.length },
  };
}
export type Summary = Awaited<ReturnType<typeof weekSummary>>;

const some = (n: number, one: string) => `${n.toLocaleString("en")} ${one}${n === 1 ? "" : "s"}`;
export function announce(s: Summary) {
  const { impressions } = s.totals;
  const change = changeOf(impressions, s.previous?.impressions);
  const best = s.posts.find((p) => p.versionId === s.best);
  const body = [
    impressions !== null ? `${some(impressions, "impression")}${change ? `, ${change > 0 ? "up" : "down"} ${Math.abs(change)}% on the week before` : ""}.` : s.silent.length ? `${s.silent.join(" and ")} ${s.silent.length === 1 ? "doesn't" : "don't"} share numbers with apps.` : "No numbers yet.",
    best ? `Most engagement: “${best.text.split("\n")[0].slice(0, 90)}”.` : "",
    s.missed ? `${some(s.missed, "version")} didn't go out.` : "",
    s.next.state === "ready" ? "This week is waiting for your approval." : "",
  ].filter(Boolean).join(" ");
  return { type: "summary_ready", title: `Last week: ${some(s.originals, "post")} went out`, body };
}

/** Announce last week from Monday 8:00 on, once, to everyone who published something. */
export async function tellSummaries(now = new Date()) {
  const db = await getDb();
  const w = schema.workspaces;
  const rows = rowsOf<{ id: string; timezone: string; told: string | null }>(await db.execute(sql`
    SELECT id, timezone, summary_told::text AS told FROM workspaces w
    WHERE EXISTS (SELECT 1 FROM versions x WHERE x.workspace_id = w.id AND x.status = 'published' AND x.published_at > ${new Date(+now - 11 * 24 * HOUR).toISOString()}::timestamptz)`));
  let told = 0;
  for (const r of rows) {
    const at = zoned(now, r.timezone);
    const last = addDays(monday(dayKey(now, r.timezone)), -7);
    if (![1, 2, 3].includes(at.weekday) || (at.weekday === 1 && at.hour < 8) || (r.told && r.told >= last)) continue;
    const s = await weekSummary(r.id, last, now);
    const [mine] = await db.update(w).set({ summaryTold: last }).where(and(eq(w.id, r.id), sql`(${w.summaryTold} IS NULL OR ${w.summaryTold} < ${last}::date)`)).returning({ id: w.id });
    if (!mine || !s.posts.length) continue;
    await notify(r.id, announce(s));
    told++;
  }
  return told;
}
