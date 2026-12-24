import { and, eq, or, sql } from "drizzle-orm";
import sharp from "sharp";
import { getDb, rowsOf, schema } from "@/db";
import { PLATFORMS } from "@/platforms";
import { checkVersion } from "@/platforms/check";
import { AppError } from "./errors";
import { loadMedia, readMedia, saveMedia, type MediaRow } from "./media";

/** Which platforms accept a file on its own, and why the others don't. */
export function fits(m: MediaRow) {
  return PLATFORMS.map((p) => {
    // A format that takes this kind of file says more about it than one that takes no files like it at all.
    const formats = [...p.formats].sort((a, b) => Number(b.media.kinds.includes(m.kind)) - Number(a.media.kinds.includes(m.kind)));
    let reason = "";
    for (const f of formats) {
      const { issues } = checkVersion({ platform: p.id, format: f.id, content: { title: "x", text: "x", parts: ["x", "x"] }, media: [m] });
      const wrong = issues.find((i) => i.level === "block" && i.code.startsWith("media") && i.code !== "media_missing");
      if (!wrong) return { platform: p.id, name: p.name, fits: true, reason: null };
      reason ||= wrong.message;
    }
    return { platform: p.id, name: p.name, fits: false, reason };
  });
}

export async function usedIn(workspaceId: string, id: string) {
  const db = await getDb();
  const one = JSON.stringify([id]);
  const p = schema.posts;
  return db.select({ id: p.id, title: p.title, body: sql<string>`left(${p.body}, 120)` }).from(p)
    .where(and(eq(p.workspaceId, workspaceId), or(sql`${p.mediaIds} @> ${one}::jsonb`, sql`EXISTS (SELECT 1 FROM versions x WHERE x.post_id = ${p.id} AND x.media_ids @> ${one}::jsonb)`))).limit(20);
}

export async function mediaSummary(workspaceId: string) {
  const db = await getDb();
  const rows = rowsOf<{ kind: string; folder: string; n: number; bytes: string | number }>(await db.execute(sql`SELECT kind, folder, count(*)::int AS n, sum(bytes) AS bytes FROM media WHERE workspace_id = ${workspaceId} GROUP BY kind, folder`));
  const count = (kind: string) => rows.filter((r) => r.kind === kind).reduce((n, r) => n + Number(r.n), 0);
  const folders = new Map<string, number>();
  for (const r of rows) if (r.folder) folders.set(r.folder, (folders.get(r.folder) ?? 0) + Number(r.n));
  return {
    images: count("image"), videos: count("video"), documents: count("document"), bytes: rows.reduce((n, r) => n + Number(r.bytes), 0),
    folders: [...folders].map(([name, files]) => ({ name, files })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** Cut a part out of an image and save it as a new file. The original stays as it is. */
export async function cropImage(workspaceId: string, id: string, area: { x: number; y: number; width: number; height: number }) {
  const [row] = await loadMedia(workspaceId, [id]);
  if (row.kind !== "image" || row.mime === "image/gif") throw new AppError("invalid", "Only still images can be cropped.");
  const { data } = await readMedia(row);
  // Turn the picture the way people see it before measuring it.
  const upright = await sharp(data).rotate().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = upright.info;
  const left = Math.min(Math.round(area.x * w), w - 1);
  const top = Math.min(Math.round(area.y * h), h - 1);
  const box = { left, top, width: Math.max(1, Math.min(Math.round(area.width * w), w - left)), height: Math.max(1, Math.min(Math.round(area.height * h), h - top)) };
  const dot = row.name.lastIndexOf(".");
  const name = `${dot > 0 ? row.name.slice(0, dot) : row.name} ${box.width}x${box.height}${dot > 0 ? row.name.slice(dot) : ""}`;
  const saved = await saveMedia(workspaceId, await sharp(upright.data).extract(box).toBuffer(), name, row.alt);
  if (!row.folder) return saved;
  const [filed] = await (await getDb()).update(schema.media).set({ folder: row.folder }).where(eq(schema.media.id, saved.id)).returning();
  return filed;
}
