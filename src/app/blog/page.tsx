import type { Metadata } from "next";
import Link from "next/link";
import { livePosts } from "@/core/blog";
import { TOPICS } from "@/core/blog-shared";
import { pageMetadata } from "@/core/site";
import { Cards } from "@/ui/blog/article";
import s from "@/ui/blog/blog.module.css";
import { minutes, opening } from "@/ui/blog/markdown";
import { Site } from "@/ui/site";

/** Until there is a post, there is nothing for a search engine to show. */
export async function generateMetadata(): Promise<Metadata> {
  return { ...pageMetadata("/blog"), ...((await livePosts(1)).length ? {} : { robots: { index: false } }) };
}

export default async function Page({ searchParams }: { searchParams: Promise<{ topic?: string | string[] }> }) {
  const { topic } = await searchParams, all = await livePosts();
  const topics = TOPICS.filter((t) => all.some((p) => p.topic === t)), now = topics.find((t) => t === topic);
  const posts = now ? all.filter((p) => p.topic === now) : all;
  return (
    <Site at="/blog" title="The WePosted blog" intro="How to choose what to post, write it for each channel, and learn from what happens next." end={{ title: "Get a strategy from one link", text: "Paste your website and read what WePosted would post for you, before you connect anything." }}>
      <section className={s.index}>
        {topics.length > 1 && <nav className={s.topics} aria-label="Topics"><Link href="/blog" aria-current={now ? undefined : "page"}>All</Link>{topics.map((t) => <Link key={t} href={{ pathname: "/blog", query: { topic: t } }} aria-current={t === now ? "page" : undefined}>{t}</Link>)}</nav>}
        {posts.length ? <Cards posts={posts.map((p) => ({ ...p, description: p.description || opening(p.body, 160), minutes: minutes(p.body) }))} /> : <p className={s.none}>There’s nothing here yet. New posts will appear on this page.</p>}
      </section>
    </Site>
  );
}
