import { currentUserId } from "@/auth";
import { finishGithub } from "@/core/code-host";
import { AppError, PlatformError } from "@/core/errors";
import { baseUrl } from "@/core/media";
import { setupOf } from "@/core/search-setup";
import { report } from "@/core/trouble";

/** Where GitHub sends people back after they sign in there. Without a repository to work in, they go on to pick one. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const back = (result: Record<string, string>) => Response.redirect(`${baseUrl()}/agents/code?${new URLSearchParams(result)}`, 303);
  const userId = await currentUserId();
  if (!userId) return Response.redirect(`${baseUrl()}/signin`, 303);
  const [code, state] = [q.get("code"), q.get("state")];
  if (!code || !state) return back({ github: "cancelled" });
  try {
    const r = await finishGithub(userId, state, code, async (id) => (await setupOf(id)).link);
    return "install" in r ? Response.redirect(r.install, 303) : back({ github: r.choose ? "choose" : "done" });
  } catch (e) {
    const known = e instanceof AppError || e instanceof PlatformError;
    if (!known) await report("github", e);
    return back({ github: "failed", message: known ? e.message.slice(0, 300) : "The sign-in didn't finish. Start it again." });
  }
}
