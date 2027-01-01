import { hosted } from "@/core/access";
import { AppError, HTTP_STATUS, PlatformError } from "@/core/errors";
import { baseUrl, finishUpload, maxUploadBytes, saveMedia, startUpload } from "@/core/media";
import { inputSchema, OPERATIONS, runOperation, type Operation } from "@/ops";
import { showMedia } from "@/ops/content";
import { getCaller } from "./caller";
import { report } from "@/core/trouble";

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(data, { status, headers: { "cache-control": "no-store", ...headers } });

export async function errorResponse(e: unknown, where = "a request"): Promise<Response> {
  if (e instanceof AppError) return json({ error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) } }, HTTP_STATUS[e.code], e.code === "unauthorized" ? { "www-authenticate": "Bearer" } : e.code === "too_many" ? { "retry-after": "60" } : {});
  // Only reached outside publishing, for example while connecting an account.
  if (e instanceof PlatformError) return json({ error: { code: "platform", message: e.message } }, 502);
  await report(where, e);
  return json({ error: { code: "internal", message: `WePosted hit an unexpected error. Try again in a minute.${hosted() ? " If it keeps happening, write to us. We can see that it happened." : " If it keeps happening, check the server's log."}` } }, 500);
}

/** Match "/posts/{id}" against a path. Fixed segments win over placeholders. */
function match(o: Operation, method: string, path: string[]): Record<string, string> | null {
  if (o.method !== method) return null;
  const want = o.path.split("/").filter(Boolean);
  if (want.length !== path.length) return null;
  const params: Record<string, string> = {};
  for (const [i, w] of want.entries()) {
    if (w.startsWith("{")) params[w.slice(1, -1)] = path[i];
    else if (w !== path[i]) return null;
  }
  return params;
}

/** Turn ?limit=5&platforms=a,b into the types the operation expects. */
function fromQuery(o: Operation, q: URLSearchParams): Record<string, unknown> {
  const { properties } = inputSchema(o);
  const out: Record<string, unknown> = {};
  for (const key of new Set(q.keys())) {
    const type = properties[key]?.type;
    const value = q.get(key)!;
    if (type === "integer" || type === "number") out[key] = value === "" ? undefined : Number(value);
    else if (type === "boolean") out[key] = value === "true" ? true : value === "false" ? false : value;
    else if (type === "array") out[key] = q.getAll(key).flatMap((x) => x.split(",")).filter(Boolean);
    else out[key] = value;
  }
  return out;
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 2_000_000) throw new AppError("invalid", "The request is too large.");
  if (!text) return {};
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new AppError("invalid", "The request body isn't valid JSON."); }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new AppError("invalid", "Send a JSON object.");
  return data as Record<string, unknown>;
}

/** The list that the CLI reads to build its commands. */
export const manifest = () => ({
  name: "weposted", version: 1,
  operations: OPERATIONS.map((o) => ({ name: o.name, summary: o.summary, scope: o.scope, method: o.method, path: o.path, destructive: o.destructive ?? false, input: inputSchema(o) })),
});

export function openapi() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const o of OPERATIONS) {
    const { properties, required = [], ...rest } = inputSchema(o);
    const inPath = [...o.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    const others = Object.keys(properties).filter((k) => !inPath.includes(k));
    const param = (name: string, where: string) => ({ name, in: where, required: where === "path" || required.includes(name), schema: properties[name] });
    (paths[o.path] ??= {})[o.method.toLowerCase()] = {
      operationId: o.name.replace(".", "_"), summary: o.summary, tags: [o.name.split(".")[0]], "x-scope": o.scope,
      parameters: [...inPath.map((n) => param(n, "path")), ...(o.method === "GET" ? others.map((n) => param(n, "query")) : [])],
      ...(o.method !== "GET" && others.length ? { requestBody: { content: { "application/json": { schema: { ...rest, properties: Object.fromEntries(others.map((k) => [k, properties[k]])), required: required.filter((r) => others.includes(r)) } } } } } : {}),
      responses: { "200": { description: "OK" }, "4XX": { description: "{ error: { code, message, details? } }" } },
    };
  }
  return {
    openapi: "3.1.0", info: { title: "WePosted API", version: "1" }, servers: [{ url: `${baseUrl()}/api/v1` }],
    components: { securitySchemes: { key: { type: "http", scheme: "bearer" } } }, security: [{ key: [] }], paths,
  };
}

async function upload(req: Request, workspaceId: string) {
  if (Number(req.headers.get("content-length")) > maxUploadBytes() + 100_000) throw new AppError("invalid", `Files must be under ${Math.round(maxUploadBytes() / 1e6)} MB.`);
  const form = await req.formData().catch(() => { throw new AppError("invalid", "Send the file as multipart form data in a field named file."); });
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("invalid", "Send the file in a field named file.");
  return showMedia(await saveMedia(workspaceId, Buffer.from(await file.arrayBuffer()), file.name, String(form.get("alt") ?? "").slice(0, 1000)));
}

export async function handleApi(req: Request, path: string[], signedInUser: () => Promise<string | null>): Promise<Response> {
  try {
    const at = `${req.method} /${path.join("/")}`;
    // These describe the API and hold no data, so they are public.
    if (at === "GET /operations") return json(manifest());
    if (at === "GET /openapi.json") return json(openapi());

    const caller = await getCaller(req, signedInUser);
    // Someone who opened another brand in a second tab must not write into it from the first.
    const brand = req.headers.get("x-weposted-brand");
    if (caller.via === "web" && brand && brand !== caller.workspaceId) throw new AppError("conflict", "You opened another brand in a different tab. Reload this page first.");
    if (["POST /media", "POST /media/uploads", "POST /media/uploads/finish"].includes(at)) {
      if (!caller.scopes.includes("write")) throw new AppError("forbidden", "This API key doesn't have the write permission.");
      if (!caller.workspaceId) throw new AppError("conflict", "Create a workspace first.");
      if (at === "POST /media") return json(await upload(req, caller.workspaceId), 201);
      const body = await readJson(req);
      if (at === "POST /media/uploads") return json(await startUpload(caller.workspaceId, Number(body.bytes) || 0));
      return json(showMedia(await finishUpload(caller.workspaceId, String(body.ticket ?? ""), String(body.name ?? ""), String(body.alt ?? "").slice(0, 1000))), 201);
    }
    const found = OPERATIONS.flatMap((o) => { const params = match(o, req.method, path); return params ? [{ o, params }] : []; })
      .sort((a, b) => Object.keys(a.params).length - Object.keys(b.params).length)[0];
    if (!found) throw new AppError("not_found", `There is no ${at}.`);
    const body = req.method === "GET" || req.method === "DELETE" ? fromQuery(found.o, new URL(req.url).searchParams) : await readJson(req);
    return json((await runOperation(found.o, caller, { ...body, ...found.params })) ?? {});
  } catch (e) {
    return errorResponse(e, `the API, ${req.method} /${path[0] ?? ""}`); // without ids
  }
}
