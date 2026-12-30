import { ImageResponse } from "next/og";
import { livePost } from "@/core/blog";
import { CARD_LOOK } from "@/core/blog-shared";

export const revalidate = 300;
export const generateStaticParams = () => [];

/** The picture shown when a post without a cover is shared: its title on the colours of the site. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const post = await livePost((await params).slug);
  if (!post) return new Response("Not found", { status: 404 });
  const [title, small] = post.title.length > 70 ? [60, 30] : [76, 30];
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", padding: 80, display: "flex", flexDirection: "column", justifyContent: "space-between", background: CARD_LOOK.paper, color: CARD_LOOK.ink }}>
      <div style={{ display: "flex", fontSize: small, color: CARD_LOOK.soft }}>{post.topic || "Blog"}</div>
      <div style={{ display: "flex", fontSize: title, lineHeight: 1.1, letterSpacing: "-0.03em" }}>{post.title}</div>
      <div style={{ display: "flex", fontSize: small }}>WePosted</div>
    </div>, { width: 1200, height: 630 });
}
