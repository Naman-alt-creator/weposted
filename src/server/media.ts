import { eq } from "drizzle-orm";
import { AppError } from "@/core/errors";
import { checkMediaUrl, loadMedia, readMedia, type MediaRow } from "@/core/media";
import { storage } from "@/core/storage";
import { getDb, schema } from "@/db";
import { errorResponse } from "./api";
import { getCaller } from "./caller";

/** Serve a file to its workspace, or to anyone holding a signed link (how Instagram and Threads fetch media). */
export async function serveMedia(req: Request, id: string, signedInUser: () => Promise<string | null>): Promise<Response> {
  try {
    const q = new URL(req.url).searchParams;
    let row: MediaRow | undefined;
    if (q.has("sig")) {
      if (!checkMediaUrl(id, q.get("exp") ?? "", q.get("as") ?? "", q.get("sig") ?? "")) throw new AppError("forbidden", "This link has expired.");
      [row] = await (await getDb()).select().from(schema.media).where(eq(schema.media.id, id));
    } else {
      const { workspaceId } = await getCaller(req, signedInUser);
      if (workspaceId) [row] = await loadMedia(workspaceId, [id]);
    }
    if (!row) throw new AppError("not_found", "WePosted can\'t find that file. It may have been deleted.");
    const convert = q.get("as") === "jpeg" && row.kind === "image" && row.mime !== "image/jpeg";
    const { data, mime } = convert ? await readMedia(row, { jpeg: true }) : { data: null, mime: row.mime };
    const size = data ? data.length : row.bytes;
    // Always a stream: some hosts limit the size of other responses.
    const body = async (start = 0, end = size - 1) => (data ? new Blob([new Uint8Array(data.subarray(start, end + 1))]).stream() : storage.stream(row.storageKey, start || end < size - 1 ? { start, end } : undefined));
    const headers: Record<string, string> = {
      "content-type": mime, "accept-ranges": "bytes", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox",
    };
    const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
      return new Response(await body(start, end), { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}` } });
    }
    return new Response(await body(), { headers: { ...headers, "content-length": String(size) } });
  } catch (e) {
    return errorResponse(e);
  }
}
