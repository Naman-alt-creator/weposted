import { AccessError } from "@/core/agent-access";
import { report } from "@/core/trouble";

// Agents that run inside a web page call these from another address. They use no cookies, so that is safe.
const OPEN = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization, mcp-protocol-version", "access-control-allow-methods": "GET, POST, OPTIONS" };
export const preflight = () => new Response(null, { status: 204, headers: OPEN });
export const reply = (data: unknown, status = 200, cache = "no-store") => Response.json(data, { status, headers: { ...OPEN, "cache-control": cache } });

/** Answers a form or JSON request, with errors in the shape the OAuth specification gives them. */
export const answering = (run: (body: Record<string, string | undefined>, raw: unknown) => unknown, ok = 200) => async (req: Request) => {
  try {
    const text = await req.text();
    if (text.length > 20_000) throw new AccessError("invalid_request", "The request is too large.");
    let raw: unknown;
    if (req.headers.get("content-type")?.includes("json")) try { raw = JSON.parse(text); } catch { throw new AccessError("invalid_request", "The body isn't valid JSON."); }
    else raw = Object.fromEntries(new URLSearchParams(text));
    const strings = Object.fromEntries(Object.entries((raw ?? {}) as object).filter((e): e is [string, string] => typeof e[1] === "string"));
    return reply((await run(strings, raw)) ?? {}, ok);
  } catch (e) {
    if (e instanceof AccessError) return reply({ error: e.code, error_description: e.message }, e.code === "invalid_client" ? 401 : 400);
    await report("an agent signing in", e);
    return reply({ error: "server_error", error_description: "WePosted hit an unexpected error. Try again." }, 500);
  }
};
