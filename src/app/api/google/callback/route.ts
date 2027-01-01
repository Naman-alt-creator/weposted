import { currentUserId } from "@/auth";
import { AppError, PlatformError } from "@/core/errors";
import { finishGoogle, startedFrom } from "@/core/google";
import { baseUrl } from "@/core/media";
import { report } from "@/core/trouble";

/** Where Google sends people back after they let WePosted read their Search Console and Analytics. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const back = (to: string, result: Record<string, string>) => Response.redirect(`${baseUrl()}${to}${new URLSearchParams(result)}`, 303);
  const userId = await currentUserId();
  if (!userId) return Response.redirect(`${baseUrl()}/signin`, 303);
  const [code, state] = [q.get("code"), q.get("state")];
  const page = (state ? await startedFrom(userId, state) : "seo") === "analytics" ? "/analytics?tab=traffic&" : "/agents/seo?";
  if (!code || !state) return back(page, { google: "cancelled" });
  try {
    const { choose } = await finishGoogle(userId, state, code);
    return back(page, { google: choose ? "choose" : "done" });
  } catch (e) {
    const known = e instanceof AppError || e instanceof PlatformError;
    if (!known) await report("google", e);
    return back(page, { google: "failed", message: known ? e.message.slice(0, 300) : "The sign-in didn't finish. Start it again." });
  }
}
