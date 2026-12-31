// The pictures in older posts. The writing screen no longer adds any.
import sharp from "sharp";
import { storage } from "./storage";

const KINDS = ["png", "jpeg", "webp", "gif"];
const key = (id: string) => `blog/${id}`;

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
