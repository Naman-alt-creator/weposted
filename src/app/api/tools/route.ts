import { AppError, HTTP_STATUS } from "@/core/errors";
import { countVisitor } from "@/core/limits";
import { readForTool } from "@/core/tool-read";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Opens one page or file for a free tool. No account is needed, so only our own pages may ask, and only so often. */
export async function POST(request: Request) {
  const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
  try {
    const from = request.headers.get("sec-fetch-site"), origin = request.headers.get("origin");
    if (from ? from !== "same-origin" : !origin || new URL(origin).host !== request.headers.get("host")) throw new AppError("forbidden", "Use this from the tool’s own page.");
    await countVisitor(request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "");
    const body = await request.text();
    if (body.length > 4000) throw new AppError("invalid", "That address is too long.");
    let asked: unknown;
    try { asked = JSON.parse(body); } catch { throw new AppError("invalid", "Type a web address first."); }
    return answer(await readForTool(asked));
  } catch (e) {
    if (e instanceof AppError) return answer({ error: e.message }, HTTP_STATUS[e.code]);
    console.error("[tools]", e instanceof Error ? e.message : e);
    return answer({ error: "That didn’t work. Try again in a minute." }, 500);
  }
}
