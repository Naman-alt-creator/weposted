import sharp from "sharp";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { handleApi } from "@/server/api";
import { runNext } from "@/worker/loop";

export type Reply = { status: number; data: any };
export type Client = (method: string, path: string, body?: unknown) => Promise<Reply>;

async function send(method: string, path: string, body: unknown, headers: Record<string, string>, userId: string | null): Promise<Reply> {
  const url = new URL(`https://weposted.example.com/api/v1${path}`);
  const form = body instanceof FormData;
  const res = await handleApi(
    new Request(url, { method, headers: { ...(form || body === undefined ? {} : { "content-type": "application/json" }), ...headers }, body: form ? (body as FormData) : body === undefined ? undefined : JSON.stringify(body) }),
    url.pathname.replace("/api/v1/", "").split("/").map(decodeURIComponent), async () => userId,
  );
  return { status: res.status, data: await res.json() };
}

export const asKey = (key: string): Client => (method, path, body) => send(method, path, body, { authorization: `Bearer ${key}` }, null);
export const asUser = (userId: string | null, origin = "https://weposted.example.com"): Client => (method, path, body) => send(method, path, body, { origin }, userId);

/** A signed-in person with a workspace. */
export async function person(name: string, timezone = "UTC") {
  const db = await getDb();
  const [user] = await db.insert(schema.users).values({ email: `${name}@example.test`, name }).returning();
  const web = asUser(user.id);
  const workspace = ok(await web("POST", "/workspace", { name: `${name}'s workspace`, timezone }));
  const key = async (...scopes: string[]) => ok(await web("POST", "/keys", { name: "test", scopes })).key as string;
  return { userId: user.id, workspaceId: workspace.id as string, web, key };
}

export function ok(r: Reply) {
  if (r.status >= 300) throw new Error(`${r.status}: ${JSON.stringify(r.data)}`);
  return r.data;
}

export async function work() { let n = 0; while (await runNext()) n++; return n; }
/** Make waiting retries due now. */
export const skipWaits = async () => (await getDb()).execute(sql`UPDATE jobs SET run_at = now() - interval '1 second' WHERE status = 'queued'`);

export const png = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#386" } }).png().toBuffer();

export async function upload(web: Client, data: Buffer, name = "photo.png") {
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(data)]), name);
  form.set("alt", "A green square");
  return ok(await web("POST", "/media", form));
}

export type Sent = { method: string; url: string; headers: Headers; body: string };
/** Replace the network. The handler answers each request; anything it doesn't expect is an error. */
export function mockNetwork(answer: (r: Sent) => { status?: number; json?: unknown; headers?: Record<string, string> } | Error | undefined) {
  const sent: Sent[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: any, init: any) => {
    const req = new Request(input, { ...init, signal: undefined });
    const r = { method: req.method, url: req.url, headers: req.headers, body: await req.text() };
    sent.push(r);
    const a = answer(r);
    if (a instanceof Error) throw a;
    if (!a) throw new Error(`Unexpected request: ${r.method} ${r.url}`);
    return new Response(a.json === undefined ? null : JSON.stringify(a.json), { status: a.status ?? 200, headers: a.headers });
  }) as typeof fetch;
  return { sent, restore: () => { globalThis.fetch = real; } };
}
