// A pretend internet and a pretend publishing run, so every channel's requests can be read without an account anywhere.
import { vi } from "vitest";
import { StillProcessing } from "@/core/errors";
import { publicRequest, safeFetch } from "@/core/safe-fetch";
import { platform } from "@/platforms";
import type { PublishContext, PublishMedia } from "@/platforms/types";
import { mockNetwork, png, type Sent } from "./helpers";

type Answer = { status?: number; json?: unknown; headers?: Record<string, string> } | Error | undefined;
type Routes = Record<string, Answer | ((r: Sent) => Answer)>;

/** Answers by "METHOD part-of-address". The first match wins, and anything else is an error. */
export function internet(routes: Routes) {
  const net = mockNetwork((r) => {
    const hit = Object.entries(routes).find(([k]) => { const [method, part] = k.split(" "); return r.method === method && r.url.includes(part); })?.[1];
    return typeof hit === "function" ? hit(r) : hit;
  });
  // Addresses typed by people go through the private-network check, which these tests replace.
  vi.mocked(publicRequest).mockImplementation(async (url, o = {}) => {
    const r = await fetch(url, { method: o.method, headers: o.headers, body: o.body ? new Uint8Array(Buffer.from(o.body)) : undefined });
    return { status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) } as Awaited<ReturnType<typeof publicRequest>>;
  });
  vi.mocked(safeFetch).mockImplementation(async (url) => {
    const r = await fetch(url);
    return { url, status: r.status, type: "text/html", body: Buffer.from(JSON.parse(await r.text())) } as unknown as Awaited<ReturnType<typeof safeFetch>>;
  });
  return {
    ...net,
    to: (part: string, method?: string) => net.sent.filter((s) => s.url.includes(part) && (!method || s.method === method)),
    json: (part: string, method = "POST") => JSON.parse(net.sent.filter((s) => s.url.includes(part) && s.method === method).at(-1)!.body),
    form: (part: string) => Object.fromEntries(new URLSearchParams(net.sent.filter((s) => s.url.includes(part) && s.method === "POST").at(-1)!.body)),
  };
}

let n = 0;
export async function image(alt = "A green square", width = 800, height = 600): Promise<PublishMedia> {
  const data = await png(width, height);
  return file({ kind: "image", mime: "image/png", data, alt, width, height });
}
export const video = (size = 1000): PublishMedia => file({ kind: "video", mime: "video/mp4", data: Buffer.alloc(size, 7), alt: "", width: 1080, height: 1920, durationMs: 20_000 });
function file(m: { kind: "image" | "video"; mime: string; data: Buffer; alt: string; width: number; height: number; durationMs?: number }): PublishMedia {
  const id = `m${++n}`;
  return {
    id, name: `file ${id}`, kind: m.kind, mime: m.mime, alt: m.alt, bytes: m.data.length, width: m.width, height: m.height, durationMs: m.durationMs ?? null,
    read: async (o?: { jpeg?: boolean }) => ({ data: m.data, mime: o?.jpeg ? "image/jpeg" : m.mime }),
    publicUrl: (o?: { jpeg?: boolean }) => `https://weposted.example.com/api/media/${id}.${o?.jpeg ? "jpg" : m.kind === "video" ? "mp4" : "png"}`,
  } as PublishMedia;
}

/** Publish the way the worker does: finished steps are remembered, and "still processing" means come back later. */
export async function publish(id: string, o: Partial<PublishContext> & { title?: string; text?: string; parts?: string[] }) {
  const p = platform(id);
  const done: Record<string, unknown> = {}, live = new Set<string>();
  const once = (kind: string) => async <T>(key: string, run: () => Promise<T>) => {
    const at = `${kind}:${key}`;
    if (!(at in done)) done[at] = await run();
    if (kind === "commit") live.add(key);
    return done[at] as T;
  };
  const { title = "A title", text = "Hello there", parts = [], ...rest } = o;
  const c = {
    externalId: "me", handle: "mia", token: "tok", meta: {}, format: p.formats[0].id, media: [], firstComment: "", ...rest,
    content: { title, text, parts }, settings: p.settings ? p.settings.parse(o.settings ?? {}) : {},
    step: once("step"), commit: once("commit"), forget: async (key: string) => { delete done[`commit:${key}`]; live.delete(key); },
  } as unknown as PublishContext;
  for (let i = 0; i < 5; i++) {
    try { return { ...(await p.publish!(c)), live }; } catch (e) { if (!(e instanceof StillProcessing)) throw Object.assign(e as Error, { live }); }
  }
  throw new Error("never finished");
}

export const session = (o: { token?: string; externalId?: string; meta?: Record<string, string> } = {}) => ({ externalId: "me", handle: "mia", token: "tok", meta: {}, ...o });
export const connectFields = async (id: string, fields: Record<string, string>) => {
  const { connect } = platform(id);
  if (connect.type !== "fields") throw new Error("not a fields platform");
  return connect.connect({ ...Object.fromEntries(connect.fields.map((f) => [f.key, ""])), ...fields });
};
export const signIn = (id: string) => {
  const { connect } = platform(id);
  if (connect.type !== "oauth") throw new Error("not a sign-in platform");
  return connect;
};
