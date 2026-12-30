import { livePosts } from "@/core/blog";
import { cardOf } from "@/core/blog-shared";

/** The newest posts, for the front page, which is a plain file and asks for them itself. */
export const revalidate = 300;
export const generateStaticParams = () => [];

export async function GET(_: Request, { params }: { params: Promise<{ count: string }> }) {
  if ((await params).count !== "3") return new Response("Not found", { status: 404 });
  return Response.json((await livePosts(3)).map(cardOf));
}
