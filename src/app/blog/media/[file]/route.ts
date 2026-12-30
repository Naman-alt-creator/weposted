import { mediaOf } from "@/core/blog-shared";
import { readImage, WIDTHS } from "@/core/blog-images";

/** A picture in a post. Storage itself stays private. Each picture has its own address that never changes, so it can be kept for a year. */
export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const media = mediaOf(`/blog/media/${(await params).file}`), q = new URL(req.url).searchParams, asked = Number(q.get("w"));
  const image = media && (await readImage(media.id, WIDTHS.includes(asked) ? asked : WIDTHS.at(-1)!, q.has("share")));
  if (!image) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(image.data), { headers: { "content-type": image.type, "cache-control": "public, max-age=31536000, s-maxage=31536000, immutable", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" } });
}
