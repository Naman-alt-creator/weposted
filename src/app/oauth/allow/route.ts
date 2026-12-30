import { currentUserId } from "@/auth";
import { AccessError, allow, denied, readRequest, refused } from "@/core/agent-access";
import { AppError } from "@/core/errors";
import { assertSameOrigin } from "@/server/caller";

const plain = (message: string, status: number) => new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
/** 303: the browser follows with a GET, so nothing from the form travels on. */
const to = (location: string) => new Response(null, { status: 303, headers: { location, "cache-control": "no-store", "referrer-policy": "no-referrer" } });

/** The answer from the form on /oauth/authorize. Reads the whole request again: nothing the browser sends is taken on trust. */
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const userId = await currentUserId();
    if (!userId) return plain("Sign in to WePosted first, then connect the agent again.", 401);
    const form = await req.formData(), text = (k: string) => { const v = form.get(k); return typeof v === "string" ? v : undefined; };
    const asked = readRequest(Object.fromEntries(["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "resource", "scope", "state"].map((k) => [k, text(k)])));
    if (refused(asked)) return asked.redirect ? to(asked.redirect) : plain(asked.message, 400);
    if (text("answer") !== "yes") return to(denied(asked));
    return to(await allow(asked, userId, text("brand") ?? "", form.getAll("may").filter((v): v is string => typeof v === "string")));
  } catch (e) {
    if (e instanceof AppError || e instanceof AccessError) return plain(e.message, 403);
    throw e;
  }
}
