import { z } from "zod";
import { createPost, deletePost, PostInput, postById, publishPost, savePost, schedulePost, unpublishPost } from "@/core/blog";
import { stageOf } from "@/core/blog-shared";
import { AppError } from "@/core/errors";
import { forFounder, nothing, refreshBlog } from "@/server/founder";

const id = z.string().max(60);
const Act = z.discriminatedUnion("do", [
  z.object({ do: z.literal("create") }),
  z.object({ do: z.literal("save"), id, post: PostInput }),
  z.object({ do: z.literal("publish"), id }), z.object({ do: z.literal("schedule"), id, at: z.string().max(40) }),
  z.object({ do: z.literal("unpublish"), id }), z.object({ do: z.literal("delete"), id }),
]);

export const POST = (req: Request) => forFounder(req, async () => {
  const parsed = Act.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new AppError("invalid", "That didn't come through right. Reload the page and try again.");
  const a = parsed.data;
  if (a.do === "create") return createPost();
  const before = await postById(a.id), seen = before && stageOf(before) === "live";
  const post = await (a.do === "save" ? savePost(a.id, a.post) : a.do === "publish" ? publishPost(a.id) : a.do === "schedule" ? schedulePost(a.id, a.at) : a.do === "unpublish" ? unpublishPost(a.id) : deletePost(a.id));
  if (seen || stageOf(post) === "live") refreshBlog();
  return post;
});
export { nothing as GET, nothing as HEAD, nothing as PUT, nothing as PATCH, nothing as DELETE, nothing as OPTIONS };
