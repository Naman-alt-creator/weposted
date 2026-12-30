import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { liveAddresses, livePosts, postById } from "@/core/blog";
import { cardOf } from "@/core/blog-shared";
import { signedInAsFounder } from "@/server/founder";
import { Editor } from "@/ui/blog/editor";

export const generateMetadata = async (): Promise<Metadata> => ((await signedInAsFounder()) ? { title: "Write a post" } : {});

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await signedInAsFounder())) notFound();
  const post = await postById((await params).id), all = await livePosts();
  if (!post) notFound();
  return <Editor post={post} others={all.map(cardOf)} live={liveAddresses(all)} />;
}
