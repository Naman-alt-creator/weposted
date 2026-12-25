// Learning from edits. When someone approves a post they changed, the difference shows how they want to sound.
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { aiMode } from "@/ai/ask";
import { findLessons } from "@/ai/lessons";
import { getDb, rowsOf, schema, type DB } from "@/db";
import type { VersionContent } from "@/db/schema";
import { hasPlatform, platform } from "@/platforms";
import { AppError } from "./errors";
import { enqueue, type Job } from "./jobs";
import { notify } from "./notify";
import { accessOf } from "./plans";

const l = schema.lessons;
const v = schema.versions;
/** One or two edits say little about a habit. */
export const MIN_EDITS = 3;
const MOST_EDITS = 12;
export const MAX_LESSONS = 15;

const flat = (c: VersionContent) => [c.title, c.text, ...c.parts].map((t) => t.trim()).filter(Boolean).join("\n\n");
const plain = (c: VersionContent) => flat(c).replace(/\s+/g, " ");
/** Edited texts the person went on to approve. A half-changed draft doesn't count yet. */
const approved = (workspaceId: string) => and(eq(v.workspaceId, workspaceId), eq(v.edited, true), isNotNull(v.written), isNull(v.learnedAt), inArray(v.status, ["scheduled", "publishing", "published"]));

/** Queue learning for everyone with enough new edits. A workspace where it failed today waits a day. */
export async function sweepEdits() {
  if (aiMode() === "demo") return;
  const rows = rowsOf<{ workspace_id: string }>(await (await getDb()).execute(sql`
    SELECT workspace_id FROM versions v
    WHERE edited AND written IS NOT NULL AND learned_at IS NULL AND written <> content AND status IN ('scheduled', 'publishing', 'published')
      AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.workspace_id = v.workspace_id AND j.type = 'learn' AND j.status = 'failed' AND j.created_at > now() - interval '1 day')
    GROUP BY workspace_id HAVING count(*) >= ${MIN_EDITS}`));
  for (const r of rows) if ((await accessOf(r.workspace_id)).plan?.learning) await enqueue(r.workspace_id, "learn", {}, `learn:${r.workspace_id}`);
}

export async function runLearn(job: Job) {
  const { workspace_id: workspaceId } = job;
  const db = await getDb();
  const rows = await db.select().from(v).where(approved(workspaceId)).orderBy(desc(v.updatedAt)).limit(MOST_EDITS);
  const changed = rows.filter((r) => plain(r.written!) !== plain(r.content));
  if (changed.length < MIN_EDITS) {
    // Only spacing changed in the others, so there is nothing to learn from them.
    const same = rows.filter((r) => !changed.includes(r)).map((r) => r.id);
    if (same.length) await db.update(v).set({ learnedAt: new Date() }).where(inArray(v.id, same));
    return;
  }
  const lessons = await db.select().from(l).where(eq(l.workspaceId, workspaceId)).orderBy(asc(l.createdAt), asc(l.id));
  const known = lessons.filter((x) => x.active);
  const name = (id: string) => (hasPlatform(id) ? platform(id).name : id);
  const found = await findLessons(workspaceId, changed.map((r) => ({ platform: name(r.platform), before: flat(r.written!).slice(0, 4000), after: flat(r.content).slice(0, 4000) })), known.map((x) => x.rule), lessons.filter((x) => !x.active).map((x) => x.rule))
    .catch((e) => { if (e instanceof AppError && e.code !== "unavailable") return []; throw e; }); // declined: the same edits would be declined again
  const added = await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await tx.update(v).set({ learnedAt: new Date() }).where(inArray(v.id, rows.map((r) => r.id)));
    const rules: string[] = [];
    let count = known.length;
    const now = Date.now();
    for (const f of found) {
      const old = f.replaces === null ? undefined : known[f.replaces];
      // Changed or removed by the person meanwhile: their choice stands.
      const [replaced] = old ? await tx.delete(l).where(and(eq(l.id, old.id), eq(l.active, true), eq(l.rule, old.rule))).returning() : [];
      if (replaced) count--;
      if (count >= MAX_LESSONS) continue;
      await tx.insert(l).values({ workspaceId, rule: f.rule, edits: f.edits, createdAt: new Date(now + rules.length) }); // a moment apart, so they keep their order
      rules.push(f.rule);
      count++;
    }
    return rules;
  });
  if (added.length) await notify(workspaceId, { type: "learned", title: "WePosted learned from your edits", body: `${added.join(" ")} New drafts follow this. Change or remove it in Brand voice.` });
}

const show = ({ workspaceId: _, active: __, ...x }: typeof l.$inferSelect) => x;
export async function listLessons(workspaceId: string) {
  return (await (await getDb()).select().from(l).where(and(eq(l.workspaceId, workspaceId), eq(l.active, true))).orderBy(asc(l.createdAt), asc(l.id))).map(show);
}

async function change(workspaceId: string, id: string, set: Partial<typeof l.$inferInsert>) {
  const [row] = await (await getDb()).update(l).set({ ...set, updatedAt: new Date() }).where(and(eq(l.id, id), eq(l.workspaceId, workspaceId), eq(l.active, true))).returning();
  if (!row) throw new AppError("not_found", "That preference isn't there any more.");
  return show(row);
}
export const rewordLesson = (workspaceId: string, id: string, rule: string) => change(workspaceId, id, { rule });
/** Kept but switched off, so the same thing isn't learned again. */
export const removeLesson = (workspaceId: string, id: string) => change(workspaceId, id, { active: false });
