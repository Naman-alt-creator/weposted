import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AppLayout from "@/app/(app)/layout";
import { allPosts } from "@/core/blog";
import { signedInAsFounder } from "@/server/founder";
import { PostList } from "@/ui/blog/list";

export const generateMetadata = async (): Promise<Metadata> => ((await signedInAsFounder()) ? { title: "Blog posts" } : {});

export default async function Page() {
  if (!(await signedInAsFounder())) notFound();
  const posts = await allPosts();
  return <AppLayout modal={null}><PostList posts={posts.map(({ id, title, topic, status, publishedAt, updatedAt }) => ({ id, title, topic, status, publishedAt, updatedAt }))} /></AppLayout>;
}
