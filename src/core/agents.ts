// Every channel has an agent: what WePosted knows about that platform, plus what the person told it, applied to everything written for it.
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { hasPlatform, platform } from "@/platforms";
import { topPosts } from "./analytics";
import { AppError } from "./errors";
import { isOver, linesOf, noteOn, type RuleNote, sameRule } from "./rules";
import { dayKey, isDay } from "./time";
import { getBrand, present } from "./versions";

const [a, b, v] = [schema.accounts, schema.brandVoices, schema.versions];
export const agentName = (platformId: string) => `${platform(platformId).name} agent`;
/** How long the person's own rules for one channel may be. */
export const MAX_RULES = 1000;

export const accountsOf = async (workspaceId: string) => (await (await getDb()).select().from(a).where(and(eq(a.workspaceId, workspaceId), ne(a.status, "disconnected"))).orderBy(asc(a.createdAt), asc(a.id))).filter((x) => hasPlatform(x.platform));
export const shown = (x: typeof a.$inferSelect) => ({ id: x.id, handle: x.handle, name: x.name, avatar: x.avatar, status: x.status });

/** The day it is where the person is. */
export async function todayFor(workspaceId: string) {
  const [w] = await (await getDb()).select({ timezone: schema.workspaces.timezone }).from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
  return dayKey(new Date(), w.timezone);
}

/** One channel's rules: the ones in force as text, each one with its dates, and the instructions it shares with every channel. */
async function rulesFor(workspaceId: string, platformId: string) {
  const [[row], today] = await Promise.all([(await getDb()).select().from(b).where(eq(b.workspaceId, workspaceId)), todayFor(workspaceId)]);
  const own = linesOf(row.channelRules[platformId]).map((text) => {
    const n = noteOn(row.ruleNotes[platformId], text);
    return { text, added: n?.added ?? null, until: n?.until ?? null, instead: n?.instead ?? null, over: isOver(n, today) };
  });
  return {
    rules: own.filter((r) => !r.over).map((r) => r.text).join("\n"), own, today,
    shared: linesOf(row.instructions).map((text) => ({ text, replaced: own.some((r) => !r.over && r.instead !== null && sameRule(r.instead, text)) })),
  };
}

/** The agents at work: one for each platform with a connected account. */
export async function listAgents(workspaceId: string) {
  const [accounts, { channelRules: rules }] = await Promise.all([accountsOf(workspaceId), getBrand(workspaceId)]);
  return [...new Set(accounts.map((x) => x.platform))].map((id) => ({
    platform: id, platformName: platform(id).name, name: agentName(id), rules: rules[id] ?? "", accounts: accounts.filter((x) => x.platform === id).map(shown),
  }));
}

/** One agent with everything it works from. Platforms without an account have one too, ready for when it is connected. */
export async function getAgent(workspaceId: string, platformId: string) {
  const p = platform(platformId);
  const db = await getDb();
  const [accounts, rules, next, best] = await Promise.all([
    accountsOf(workspaceId), rulesFor(workspaceId, p.id),
    db.select().from(v).where(and(eq(v.workspaceId, workspaceId), eq(v.platform, p.id), eq(v.status, "scheduled"))).orderBy(asc(v.scheduledAt)).limit(5),
    topPosts(workspaceId, { days: 90, platform: p.id, limit: 3, sort: "engagements" }),
  ]);
  return {
    platform: p.id, platformName: p.name, name: agentName(p.id), ...rules, advice: p.advice ?? [], maxText: p.maxText, formats: p.formats.map((f) => f.name), publishing: p.publishing, threads: Boolean(p.threads),
    accounts: accounts.filter((x) => x.platform === p.id).map(shown), upcoming: await present(workspaceId, next), best: best.filter((x) => x.engagements),
  };
}

export type RuleChange = { rules?: string; add?: string; until?: string | null; instead?: string; replace?: string; remove?: string };

/** Change one agent's rules and leave the others alone. `add` puts a line under the rules it has, or in the place of the one in `replace`. */
export async function updateAgent(workspaceId: string, platformId: string, i: RuleChange) {
  platform(platformId);
  const today = await todayFor(workspaceId);
  if (i.until && (!isDay(i.until) || i.until < today)) throw new AppError("invalid", "Pick today or a later day.");
  const add = i.add?.replace(/\s+/g, " ").trim();
  if (!add && (i.until !== undefined || i.instead || i.replace)) throw new AppError("invalid", "Write the instruction first.");
  await (await getDb()).transaction(async (tx) => {
    const [row] = await tx.select({ rules: b.channelRules, notes: b.ruleNotes }).from(b).where(eq(b.workspaceId, workspaceId)).for("update");
    const { [platformId]: had = "", ...others } = row.rules;
    const { [platformId]: hadNotes = [], ...otherNotes } = row.notes;
    let lines = linesOf(i.rules ?? had);
    // Rules written out whole all apply from now on, even one that had ended.
    let notes: RuleNote[] = i.rules === undefined ? hadNotes : hadNotes.filter((n) => !isOver(n, today));
    const find = (text: string) => { const at = lines.findIndex((l) => sameRule(l, text)); if (at < 0) throw new AppError("not_found", "That instruction isn't there any more. Reload the page."); return at; };
    if (i.remove) lines.splice(find(i.remove), 1);
    if (add) {
      const from = i.replace ? lines[find(i.replace)] : lines.find((l) => sameRule(l, add));
      const old = from ? noteOn(notes, from) : undefined;
      // Saying the same thing twice keeps the first wording.
      const text = from && !i.replace ? from : add;
      const note: RuleNote = { text, added: old?.added ?? new Date().toISOString() };
      const until = i.until === undefined && !isOver(old, today) ? old?.until : i.until;
      const instead = i.instead?.trim() || old?.instead;
      if (until) note.until = until;
      if (instead) note.instead = instead;
      lines = from ? lines.map((l) => (l === from ? text : l)) : [...lines, text];
      lines = lines.filter((l, n) => lines.findIndex((x) => sameRule(x, l)) === n);
      notes = [...notes.filter((n) => !sameRule(n.text, text) && !(from && sameRule(n.text, from))), note];
    }
    const next = lines.join("\n");
    if (next.length > MAX_RULES) throw new AppError("invalid", `Instructions for one channel can be ${MAX_RULES} characters in all. Shorten or remove one first.`);
    const kept = notes.filter((n) => lines.some((l) => sameRule(l, n.text)));
    await tx.update(b).set({ channelRules: next ? { ...others, [platformId]: next } : others, ruleNotes: kept.length ? { ...otherNotes, [platformId]: kept } : otherNotes, updatedAt: sql`now()` }).where(eq(b.workspaceId, workspaceId));
  });
  return getAgent(workspaceId, platformId);
}
