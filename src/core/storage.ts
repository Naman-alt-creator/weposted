import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { AppError } from "./errors";

type Range = { start: number; end: number };

/** Where media files live. Implement this to add another kind of storage. */
export interface Storage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  /** Read a file, or part of it (both ends included), without holding it in memory. */
  stream(key: string, range?: Range): Promise<ReadableStream<Uint8Array>>;
  remove(key: string): Promise<void>;
  /** A short-lived address the browser can PUT a file to, for hosts that limit request sizes. Null if files should be sent to WePosted. */
  uploadUrl(key: string, maxBytes: number): Promise<string | null>;
}

const check = (key: string) => {
  if (!/^[\w-]+\/[\w-]+$/.test(key)) throw new Error("Bad storage key.");
  return key;
};

const file = (key: string) => path.join(path.resolve(/*turbopackIgnore: true*/ process.env.WEPOSTED_MEDIA_DIR || ".data/media"), check(key));

export const disk: Storage = {
  async put(key, data) {
    await mkdir(path.dirname(file(key)), { recursive: true });
    await writeFile(file(key), data);
  },
  get: (key) => readFile(file(key)),
  stream: async (key, range) => Readable.toWeb(createReadStream(file(key), range)) as ReadableStream<Uint8Array>,
  remove: (key) => rm(file(key), { force: true }),
  uploadUrl: async () => null,
};

/** Vercel Blob, in a private store. Used when a store is connected to the project. */
export const blob: Storage = {
  async put(key, data) {
    const { put } = await import("@vercel/blob");
    await put(check(key), data, { access: "private", contentType: "application/octet-stream" });
  },
  get: async (key) => buffer(await blob.stream(key)),
  async stream(key, range) {
    const { get } = await import("@vercel/blob");
    const found = await get(check(key), { access: "private", ...(range ? { headers: { range: `bytes=${range.start}-${range.end}` } } : {}) });
    if (!found?.stream) throw new AppError("not_found", "WePosted can\'t find that file. It may have been deleted.");
    // If the whole file came back instead of the part we asked for, cut it ourselves.
    if (range && !found.headers.has("content-range")) return new Blob([new Uint8Array((await buffer(found.stream)).subarray(range.start, range.end + 1))]).stream();
    return found.stream;
  },
  async remove(key) {
    const { del } = await import("@vercel/blob");
    await del(check(key));
  },
  async uploadUrl(key, maxBytes) {
    const { issueSignedToken, presignUrl } = await import("@vercel/blob");
    const limits = { pathname: check(key), maximumSizeInBytes: maxBytes, validUntil: Date.now() + 3600_000 };
    const token = await issueSignedToken({ ...limits, operations: ["put"] });
    return (await presignUrl(token, { ...limits, operation: "put", access: "private", addRandomSuffix: false, allowOverwrite: false })).presignedUrl;
  },
};

const hasBlob = () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
/** Read on each use, so tests and scripts can change the settings. */
const current = (): Storage => {
  if (hasBlob()) return blob;
  if (process.env.VERCEL) throw new AppError("conflict", "File storage isn't set up. Connect a private Vercel Blob store to this project.");
  return disk;
};

export const storage: Storage = {
  put: async (key, data) => current().put(key, data),
  get: async (key) => current().get(key),
  stream: async (key, range) => current().stream(key, range),
  remove: async (key) => current().remove(key),
  uploadUrl: async (key, maxBytes) => current().uploadUrl(key, maxBytes),
};
