import type { MetadataRoute } from "next";
import { livePosts } from "@/core/blog";
import { EVERY, SITE } from "@/core/site";

export const dynamic = "force-dynamic"; // a post joins the moment its time comes

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await livePosts().catch((e) => { console.error("[sitemap]", e); return []; }); // the other pages still count
  return [
    ...Object.entries(EVERY).filter(([path]) => path !== "/blog" || posts.length).map(([path, p]) => ({ url: SITE + path, lastModified: p.changed })), // an empty blog isn't worth a visit
    ...posts.map((p) => ({ url: `${SITE}/blog/${p.slug}`, lastModified: (p.updatedAt > p.publishedAt! ? p.updatedAt : p.publishedAt!).slice(0, 10) })),
  ];
}
