import sharp from "sharp";
import { MAX_IMAGE } from "./blog-shared";
import { AppError } from "./errors";
import { storage } from "./storage";

const KINDS = ["png", "jpeg", "webp", "gif"];
const key = (id: string) => `blog/${id}`;

/** The picture's address, once its contents say it is one. Its name and claimed type prove nothing. */
async function addressOf(id: string, data: Buffer) {
  if (data.length > MAX_IMAGE) throw new AppError("invalid", "Pictures can be up to 5 MB.");
  const meta = await sharp(data).metadata().catch(() => null);
  if (!meta || !KINDS.includes(meta.format ?? "")) throw new AppError("invalid", "Use a PNG, JPG, WebP or GIF picture.");
  await sharp(data).resize({ width: 16 }).toBuffer().catch(() => { throw new AppError("invalid", "This picture is damaged. Try another one."); });
  const turned = (meta.orientation ?? 1) >= 5; // phone photos store their rotation separately
  return `/blog/media/${id}-${turned ? meta.height : meta.width}x${turned ? meta.width : meta.height}`;
}

export async function saveImage(data: Buffer): Promise<string> {
  const id = crypto.randomUUID(), src = await addressOf(id, data);
  await storage.put(key(id), data);
  return src;
}

/** Where the browser can send a picture straight to storage, for hosts that limit request sizes. Null: send it to WePosted. */
export async function startImage(bytes: number): Promise<{ id: string; url: string } | null> {
  if (!(bytes > 0 && bytes <= MAX_IMAGE)) throw new AppError("invalid", "Pictures can be up to 5 MB.");
  const id = crypto.randomUUID(), url = await storage.uploadUrl(key(id), MAX_IMAGE);
  return url ? { id, url } : null;
}

/** Checks what was sent straight to storage, and throws it away if it isn't a picture. */
export async function finishImage(id: string): Promise<string> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw new AppError("invalid", "That upload isn't a picture for the blog.");
  try { return await addressOf(id, await storage.get(key(id))); } catch (e) { await storage.remove(key(id)); throw e; }
}

export const WIDTHS = [640, 1200, 2000];
/** A picture ready for a page: turned the right way up, no wider than asked, as WebP. `share` is the shape link previews use. GIFs stay as they are, because they may move. Null if there is none. */
export async function readImage(id: string, width: number, share = false): Promise<{ data: Buffer; type: string } | null> {
  const data = await storage.get(key(id)).catch(() => null);
  const meta = data && (await sharp(data).metadata().catch(() => null));
  if (!data || !meta || !KINDS.includes(meta.format ?? "")) return null;
  if (share) return { data: await sharp(data).rotate().resize({ width: 1200, height: 630, fit: "cover" }).flatten({ background: "white" }).jpeg({ quality: 82 }).toBuffer(), type: "image/jpeg" };
  if (meta.format === "gif") return { data, type: "image/gif" };
  return { data: await sharp(data).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(), type: "image/webp" };
}
