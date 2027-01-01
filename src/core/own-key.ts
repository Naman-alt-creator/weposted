// Someone's own OpenAI key, for plans that allow it. OpenAI bills them, so this server's limits on AI work don't apply while it works.
import { and, eq } from "drizzle-orm";
import { aiMode } from "@/ai/mode";
import { KeyError, tryKey } from "@/ai/openai";
import { getDb, schema } from "@/db";
import { decrypt, encrypt } from "./crypto";
import { AppError } from "./errors";
import { notify } from "./notify";
import { accessOf, accessOfUser, billingOn, ownedBrands } from "./plans";

const k = schema.aiKeys;
const rowOf = async (userId: string) => (await (await getDb()).select().from(k).where(eq(k.userId, userId)))[0];

export type OwnKey = { key: string; userId: string };
/** The key a brand's AI work runs on, or null for this server's own. */
export async function ownKeyOf(workspaceId: string): Promise<OwnKey | null> {
  if (!billingOn()) return null;
  const a = await accessOf(workspaceId);
  if (!a.own) return null;
  const row = await rowOf(a.ownerId);
  if (!row) return null;
  try { return { key: decrypt(row.key), userId: a.ownerId }; } catch { await keyFailed(a.ownerId, "WePosted couldn't read your saved key."); return null; }
}

/** It stopped working: say so once, and go back to what the plan includes. */
export async function keyFailed(userId: string, problem: string) {
  const [row] = await (await getDb()).update(k).set({ problem, updatedAt: new Date() }).where(and(eq(k.userId, userId), eq(k.problem, ""))).returning({ id: k.userId });
  const [brand] = row ? await ownedBrands(userId) : [];
  if (brand) await notify(brand.id, { type: "ai_key", title: "Your OpenAI key stopped working", body: `${problem} Until you fix it in Settings under Plan, WePosted uses the amounts in your plan.` });
}

/** What the Plan page shows. Never the key itself. */
export async function keyState(userId: string) {
  const [row, { plan, own }] = await Promise.all([rowOf(userId), accessOfUser(userId)]);
  const allowed = Boolean(plan?.ownKey) && aiMode() === "openai";
  return { allowed, saved: Boolean(row), hint: row?.hint ?? "", problem: row?.problem ?? "", inUse: own };
}

/** Save a key, or try the saved one again. It is used for one short question to each model first, so a key that can't write is never kept. */
export async function saveKey(userId: string, given?: string) {
  const { allowed } = await keyState(userId), row = await rowOf(userId);
  if (!allowed) throw new AppError("plan", "Your own OpenAI key works with the Pro plan. You can move to it in Settings under Plan.");
  if (!given && !row) throw new AppError("invalid", "Paste your OpenAI key first.");
  const key = given?.trim() ?? decrypt(row.key);
  if (!/^sk-[\w-]{20,}$/.test(key)) throw new AppError("invalid", "That doesn't look like an OpenAI key. It starts with sk-.");
  try { await tryKey(key); } catch (e) { throw e instanceof KeyError ? new AppError("invalid", e.message) : e; }
  const set = { key: encrypt(key), hint: key.slice(-4), problem: "", updatedAt: new Date() };
  await (await getDb()).insert(k).values({ userId, ...set }).onConflictDoUpdate({ target: k.userId, set });
}
export async function deleteKey(userId: string) { await (await getDb()).delete(k).where(eq(k.userId, userId)); }
