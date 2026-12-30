import { revalidatePath } from "next/cache";
import { currentUser } from "@/auth";
import { isFounder } from "@/core/access";
import { AppError, HTTP_STATUS } from "@/core/errors";
import { assertSameOrigin } from "./caller";

/** Only the person who writes the blog, signed in. Sign-in takes confirmed addresses only (maySignIn). */
export const signedInAsFounder = async () => isFounder((await currentUser())?.email);

/** Any other way of asking. Left out, Next.js would answer "wrong method", which says that something is here. */
export const nothing = () => new Response("Not found", { status: 404 });

/** Runs a request from the writing screen, after checking who sent it. To anyone else there is nothing here. */
export async function forFounder(req: Request, work: () => Promise<unknown>): Promise<Response> {
  if (!(await signedInAsFounder())) return nothing();
  try {
    assertSameOrigin(req);
    return Response.json(await work(), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof AppError) return Response.json({ error: { message: e.message, code: e.code } }, { status: HTTP_STATUS[e.code] });
    console.error("[blog]", e);
    return Response.json({ error: { message: "That didn't work. Your text is still here, so try again.", code: "internal" } }, { status: 500 });
  }
}

/** After a change people can see. Every post, because others may link to this one or show it as related. The list and the sitemap are made fresh each time. */
export function refreshBlog() {
  revalidatePath("/blog/[slug]", "page");
  revalidatePath("/blog/[slug]/card", "page");
  revalidatePath("/blog/latest/3");
}
