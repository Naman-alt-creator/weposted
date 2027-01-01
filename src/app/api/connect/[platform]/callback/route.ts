import { currentUserId } from "@/auth";
import { finishConnect } from "@/core/accounts";
import { AppError, PlatformError } from "@/core/errors";
import { baseUrl } from "@/core/media";
import { report } from "@/core/trouble";

/** Where a platform sends people back after they allow access. */
export async function GET(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  const q = new URL(req.url).searchParams;
  const back = (result: Record<string, string>) => Response.redirect(`${baseUrl()}/channels?${new URLSearchParams({ platform, ...result })}`, 303);
  const userId = await currentUserId();
  if (!userId) return Response.redirect(`${baseUrl()}/signin`, 303);
  const [code, state] = [q.get("code"), q.get("state")];
  if (!code || !state) return back({ connect: "cancelled" });
  try {
    const done = await finishConnect(userId, platform, state, code);
    return back(done.choose ? { connect: "choose", choose: done.choose } : { connect: "done" });
  } catch (e) {
    const known = e instanceof AppError || e instanceof PlatformError;
    if (!known) await report(`connect ${platform}`, e);
    return back({ connect: "failed", message: known ? e.message.slice(0, 300) : "The sign-in didn't finish. Start it again from Channels." });
  }
}
