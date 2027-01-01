// Posts from what someone ships. It looks at one GitHub repository every hour, and a new release becomes a draft in the Agents Feed.
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { aiMode } from "@/ai/mode";
import { getDb, schema } from "@/db";
import { linkOf, releasesIn, type Release } from "./code-host";
import { AppError } from "./errors";
import { enqueue, type Job } from "./jobs";
import { accessOf, up } from "./plans";
import { addRelease } from "./week";

const r = schema.releaseWatches;
/** A little under an hour, so a look never slips to the next one. */
const EVERY = 55 * 60_000;
const rowOf = async (workspaceId: string) => (await (await getDb()).select().from(r).where(eq(r.workspaceId, workspaceId)))[0];
const change = async (workspaceId: string, set: Partial<typeof r.$inferInsert>) => { await (await getDb()).update(r).set({ ...set, updatedAt: new Date() }).where(eq(r.workspaceId, workspaceId)); };

export async function releasesOf(workspaceId: string) {
  const [l, row, { plan }] = await Promise.all([linkOf(workspaceId), rowOf(workspaceId), accessOf(workspaceId)]);
  const repos = l?.repos.map((x) => x.name) ?? [];
  const repo = row && repos.includes(row.repo) ? row.repo : l?.repo ?? "";
  return { allowed: Boolean(plan?.releases), connected: Boolean(l) && l!.status === "active", repos, repo, on: Boolean(row?.watching && plan?.releases && repo), said: row && row.repo === repo ? row.said : "", checkedAt: row?.checkedAt ?? null };
}

/** Choose the repository, or switch it on or off. Only releases from that moment on become posts. */
export async function setReleases(workspaceId: string, i: { repo?: string; on?: boolean }) {
  const [now, { plan }] = await Promise.all([releasesOf(workspaceId), accessOf(workspaceId)]);
  const on = i.on ?? (i.repo ? true : now.on), repo = i.repo ?? now.repo;
  if (on && !now.allowed) throw new AppError("plan", plan ? `${plan.name} doesn't write posts from releases.${up(plan)}` : "Choose a plan first, in Settings under Plan.");
  if (on && !now.connected) throw new AppError("conflict", "Connect GitHub first, on the Coding agent's page.");
  if (on && !repo) throw new AppError("invalid", "Pick a repository first.");
  if (i.repo && !now.repos.includes(i.repo)) throw new AppError("invalid", "That repository isn't among the ones you allowed.");
  if (!repo) return now;
  const set = { repo, watching: on, updatedAt: new Date(), ...(on && (repo !== now.repo || !now.on) ? { since: new Date(), said: "", checkedAt: null } : {}) };
  await (await getDb()).insert(r).values({ workspaceId, ...set }).onConflictDoUpdate({ target: r.workspaceId, set });
  return releasesOf(workspaceId);
}

/** Ask about every repository that hasn't been looked at for an hour. */
export async function sweepReleases(now = Date.now()) {
  if (aiMode() === "demo") return 0;
  const l = schema.codeLinks;
  const rows = await (await getDb()).select({ workspaceId: r.workspaceId }).from(r).innerJoin(l, eq(l.workspaceId, r.workspaceId))
    .where(and(eq(r.watching, true), eq(l.status, "active"), or(isNull(r.checkedAt), lt(r.checkedAt, new Date(now - EVERY)))));
  let started = 0;
  for (const { workspaceId } of rows) {
    if (!(await accessOf(workspaceId)).plan?.releases) continue;
    await enqueue(workspaceId, "releases", {}, `releases:${workspaceId}`);
    started++;
  }
  return started;
}

/** Lines nobody outside the team would read: version bumps, chores, and what GitHub adds by itself. */
const ROUTINE = /full changelog|new contributors|made their first contribution|dependabot|renovate|^(chore|build|ci|tests?|refactor|style|deps)(\([^)]*\))?!?:|^(bump|upgrade|update) \S+ (from|to) v?\d|^fix(ed)? typos?\b/i;
/** What the notes really say, a line each. Empty when it was only routine work. */
export function newsIn(notes: string): string[] {
  const lines = notes.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)
    .map((l) => ({ heading: /^\s*#{1,6}\s/.test(l), text: l.replace(/^\s*(#{1,6}|[-*+]|\d+\.)\s+/, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*|__|`/g, "").replace(/\s+by @[\w-]+(\[bot\])?(\s+in\s+\S+)?\s*$/i, "").replace(/\s*\(?#\d+\)?\s*$/, "").trim() }))
    .filter((l) => l.text && !ROUTINE.test(l.text));
  if (!lines.some((l) => !l.heading)) return [];
  let room = 4000;
  return lines.map((l) => l.text.slice(0, 500)).filter((t) => (room -= t.length) > 0).slice(0, 40);
}
const nameOf = (x: Release) => { const name = x.name?.trim(); return !name || name === x.tag || name === `v${x.tag}` ? `New in ${x.tag}` : name.includes(x.tag) ? name : `New in ${x.tag}: ${name}`; };

/** One look. However many releases came out since the last one, they make one post. */
export async function runReleases(job: Job) {
  const { workspace_id: workspaceId } = job, row = await rowOf(workspaceId);
  if (!row?.watching || !(await accessOf(workspaceId)).plan?.releases) return;
  await change(workspaceId, { checkedAt: new Date() }); // first, so trouble isn't met again every few minutes
  try {
    const fresh = (await releasesIn(workspaceId, row.repo)).filter((x) => +x.at > +row.since).sort((a, b) => +b.at - +a.at);
    if (!fresh.length) return;
    const [newest] = fresh, lines = newsIn(fresh.map((x) => x.notes).join("\n"));
    if (lines.length) await addRelease(workspaceId, { title: nameOf(newest).slice(0, 200), lines, link: newest.url });
    await change(workspaceId, { since: newest.at, said: lines.length ? `Wrote a post about ${newest.tag}.` : `${newest.tag} came out, but its notes had nothing to post about.` });
  } catch (e) {
    if (!(e instanceof AppError)) throw e; // tried again in a little while
    await change(workspaceId, { said: e.message });
  }
}
