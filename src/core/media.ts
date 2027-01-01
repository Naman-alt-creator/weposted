import { and, eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { getDb, schema } from "@/db";
import type { MediaInfo, PublishMedia } from "@/platforms/types";
import { sign, verifySignature } from "./crypto";
import { AppError } from "./errors";
import { assertSpace } from "./plans";
import { storage } from "./storage";

export type MediaRow = typeof schema.media.$inferSelect;
export const maxUploadBytes = () => Number(process.env.WEPOSTED_MAX_UPLOAD_MB || 500) * 1e6;

const IMAGE: Record<string, string> = { jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp" };

/** Length of an MP4 or MOV, read from its movie header. Null if it can't be found. */
export function videoDurationMs(b: Buffer): number | null {
  const find = (start: number, end: number, type: string): [number, number] | null => {
    for (let at = start; at + 8 <= end; ) {
      let size = b.readUInt32BE(at);
      let head = 8;
      if (size === 1 && at + 16 <= end) { size = Number(b.readBigUInt64BE(at + 8)); head = 16; }
      if (size === 0) size = end - at;
      if (size < head) return null;
      if (b.toString("latin1", at + 4, at + 8) === type) return [at + head, Math.min(at + size, end)];
      at += size;
    }
    return null;
  };
  const moov = find(0, b.length, "moov");
  const mvhd = moov && find(moov[0], moov[1], "mvhd");
  if (!mvhd || mvhd[1] - mvhd[0] < 32) return null;
  const at = mvhd[0];
  const [scale, length] = b[at] === 1 ? [b.readUInt32BE(at + 20), Number(b.readBigUInt64BE(at + 24))] : [b.readUInt32BE(at + 12), b.readUInt32BE(at + 16)];
  return scale ? Math.round((length / scale) * 1000) : null;
}

/** What a file really is, judged by its contents rather than its name or claimed type. */
async function identify(data: Buffer): Promise<MediaInfo> {
  const base = { bytes: data.length, width: null, height: null, durationMs: null };
  if (data.subarray(0, 5).toString("latin1") === "%PDF-") return { ...base, kind: "document", mime: "application/pdf" };
  if (data.subarray(4, 8).toString("latin1") === "ftyp") {
    const brand = data.subarray(8, 12).toString("latin1");
    if (!/^(avif|avis|heic|heix|mif1|msf1)$/.test(brand)) {
      return { ...base, kind: "video", mime: brand === "qt  " ? "video/quicktime" : "video/mp4", durationMs: videoDurationMs(data) };
    }
  }
  const meta = await sharp(data).metadata().catch(() => null);
  const mime = meta && IMAGE[meta.format ?? ""];
  if (!meta || !mime) throw new AppError("invalid", "Use a JPEG, PNG, GIF or WebP image, an MP4 or MOV video, or a PDF.");
  const turned = (meta.orientation ?? 1) >= 5; // phone photos store their rotation separately
  return { ...base, kind: "image", mime, width: (turned ? meta.height : meta.width) ?? null, height: (turned ? meta.width : meta.height) ?? null };
}

function assertSize(bytes: number) {
  if (!bytes) throw new AppError("invalid", "That file is empty. Choose another one.");
  if (bytes > maxUploadBytes()) throw new AppError("invalid", `Files must be under ${Math.round(maxUploadBytes() / 1e6)} MB.`);
}

export async function saveMedia(workspaceId: string, data: Buffer, name: string, alt = ""): Promise<MediaRow> {
  assertSize(data.length);
  await assertSpace(workspaceId, data.length);
  const info = await identify(data);
  const id = crypto.randomUUID();
  const storageKey = `${workspaceId}/${id}`;
  await storage.put(storageKey, data);
  const db = await getDb();
  const [row] = await db.insert(schema.media).values({ id, workspaceId, ...info, name: name.slice(0, 200) || "file", alt, storageKey }).returning();
  return row;
}

/** Start a large upload that goes straight to storage. The url is null when the file should be sent to WePosted instead. */
export async function startUpload(workspaceId: string, bytes: number): Promise<{ url: string | null; ticket: string | null }> {
  assertSize(bytes);
  await assertSpace(workspaceId, bytes);
  const id = crypto.randomUUID();
  const url = await storage.uploadUrl(`${workspaceId}/${id}`, bytes);
  if (!url) return { url: null, ticket: null };
  const ticket = `${id}.${Math.floor(Date.now() / 1000) + 2 * 3600}`;
  return { url, ticket: `${ticket}.${sign(`upload.${workspaceId}.${ticket}`)}` };
}

/** Check a file that was sent straight to storage, then add it to the library. Safe to repeat. */
export async function finishUpload(workspaceId: string, ticket: string, name: string, alt: string): Promise<MediaRow> {
  const [id = "", exp = "", sig = ""] = ticket.split(".");
  if (!(Number(exp) > Date.now() / 1000) || !verifySignature(`upload.${workspaceId}.${id}.${exp}`, sig)) throw new AppError("invalid", "This upload has expired. Upload the file again.");
  const db = await getDb();
  const existing = () => db.query.media.findFirst({ where: and(eq(schema.media.id, id), eq(schema.media.workspaceId, workspaceId)) });
  const done = await existing();
  if (done) return done;
  const storageKey = `${workspaceId}/${id}`;
  const data = await storage.get(storageKey);
  let info: MediaInfo;
  try {
    assertSize(data.length);
    await assertSpace(workspaceId, data.length);
    info = await identify(data);
  } catch (e) {
    await storage.remove(storageKey);
    throw e;
  }
  const [row] = await db.insert(schema.media).values({ id, workspaceId, ...info, name: name.slice(0, 200) || "file", alt, storageKey }).onConflictDoNothing().returning();
  return row ?? (await existing())!;
}

/** Media rows in the order asked for. Fails if any is missing or belongs to another workspace. */
export async function loadMedia(workspaceId: string, ids: string[]): Promise<MediaRow[]> {
  if (!ids.length) return [];
  const db = await getDb();
  const rows = await db.select().from(schema.media).where(and(eq(schema.media.workspaceId, workspaceId), inArray(schema.media.id, ids)));
  return ids.map((id) => {
    const row = rows.find((r) => r.id === id);
    if (!row) throw new AppError("not_found", `That file isn't here any more (${id}). Add it again.`);
    return row;
  });
}

export async function readMedia(row: MediaRow, opts: { jpeg?: boolean; maxBytes?: number } = {}): Promise<{ data: Buffer; mime: string }> {
  const data = await storage.get(row.storageKey);
  const small = !opts.maxBytes || data.length <= opts.maxBytes;
  if (row.kind !== "image" || (small && (!opts.jpeg || row.mime === "image/jpeg"))) return { data, mime: row.mime };
  for (const [width, quality] of [[4096, 90], [2400, 85], [1600, 80], [1080, 70]]) {
    const out = await sharp(data).rotate().resize({ width, withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality }).toBuffer();
    if (!opts.maxBytes || out.length <= opts.maxBytes) return { data: out, mime: "image/jpeg" };
  }
  throw new AppError("invalid", "This picture is too big to shrink enough for this channel. Add a smaller one.");
}

/** The address people open. On Vercel it defaults to the project's production address. */
export const baseUrl = () => (process.env.WEPOSTED_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) || "http://localhost:3000").replace(/\/+$/, "");
/** Instagram and Threads download media themselves, which can't work from a private address. */
export const hasPublicUrl = () => {
  const u = new URL(baseUrl());
  return u.protocol === "https:" && !/^(localhost|127\.|10\.|192\.168\.|\[)/.test(u.hostname) && !/\.(local|test|localhost)$/.test(u.hostname);
};

const ENDINGS: Record<string, string> = { ...Object.fromEntries(Object.entries(IMAGE).map(([end, mime]) => [mime, end === "jpeg" ? "jpg" : end])), "video/mp4": "mp4", "video/quicktime": "mov", "application/pdf": "pdf" };
/** A link that works without signing in, for a limited time and only for this file. */
export function signedMediaUrl(id: string, opts: { jpeg?: boolean; hours?: number; mime?: string } = {}): string {
  const exp = Math.floor(Date.now() / 1000) + (opts.hours ?? 24) * 3600;
  const as = opts.jpeg ? "jpeg" : "file";
  const ending = opts.jpeg ? "jpg" : ENDINGS[opts.mime ?? ""];
  return `${baseUrl()}/api/media/${id}${ending ? `.${ending}` : ""}?${new URLSearchParams({ exp: String(exp), as, sig: sign(`${id}.${exp}.${as}`) })}`;
}
export const checkMediaUrl = (id: string, exp: string, as: string, sig: string) =>
  Number(exp) > Date.now() / 1000 && verifySignature(`${id}.${exp}.${as}`, sig);

export const publishable = (row: MediaRow): PublishMedia => ({
  id: row.id, name: row.name, alt: row.alt, kind: row.kind, mime: row.mime, bytes: row.bytes, width: row.width, height: row.height, durationMs: row.durationMs,
  read: (o) => readMedia(row, o),
  publicUrl: (o) => signedMediaUrl(row.id, { ...o, mime: row.mime }),
});
