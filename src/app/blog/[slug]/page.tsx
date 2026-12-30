import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { AUTHOR } from "@/core/author";
import { liveAddresses, livePost, livePosts } from "@/core/blog";
import { cardOf, DESCRIPTION_MAX, mediaOf, relatedTo, type BlogPost } from "@/core/blog-shared";
import { breadcrumbs, SITE } from "@/core/site";
import { Article } from "@/ui/blog/article";
import { opening } from "@/ui/blog/markdown";
import { Frame } from "@/ui/site";

/** Made on the first visit, then kept for up to 5 minutes. So a planned post appears by itself, at most that long after its time. A change made in the writing screen shows at once. */
export const revalidate = 300;
export const generateStaticParams = () => [];

type Props = { params: Promise<{ slug: string }> };
const find = cache(async ({ params }: Props): Promise<BlogPost> => {
  const { slug } = await params, post = /^[a-z0-9-]{1,100}$/.test(slug) ? await livePost(slug) : null;
  if (!post) notFound();
  if (post.slug !== slug) permanentRedirect(`/blog/${post.slug}`);
  return post;
});
const summary = (p: BlogPost) => p.description || opening(p.body, DESCRIPTION_MAX);
const picture = (p: BlogPost) => ({ url: p.cover ? `${SITE}${p.cover}?share` : `${SITE}/blog/${p.slug}/card`, width: 1200, height: 630, alt: p.title });

export async function generateMetadata(props: Props): Promise<Metadata> {
  const p = await find(props), url = `${SITE}/blog/${p.slug}`, description = summary(p), title = p.title.length <= 49 ? `${p.title} | WePosted` : p.title;
  return {
    title: { absolute: title }, description, alternates: { canonical: url },
    openGraph: { type: "article", siteName: "WePosted", url, title: p.title, description, images: [picture(p)], publishedTime: p.publishedAt!, modifiedTime: changed(p), ...(p.topic ? { section: p.topic } : {}) },
    twitter: { card: "summary_large_image", title: p.title, description, images: [picture(p)] },
  };
}
/** A planned post was last edited before it went out. */
const changed = (p: BlogPost) => (p.updatedAt > p.publishedAt! ? p.updatedAt : p.publishedAt!);

export default async function Page(props: Props) {
  const p = await find(props), all = await livePosts(), size = p.cover && mediaOf(p.cover);
  const us = { "@type": "Organization", "@id": `${SITE}/#organization`, name: "WePosted", url: `${SITE}/`, logo: `${SITE}/logo.png` };
  const article = {
    "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, description: summary(p), datePublished: p.publishedAt, dateModified: changed(p),
    mainEntityOfPage: `${SITE}/blog/${p.slug}`, url: `${SITE}/blog/${p.slug}`, inLanguage: "en", ...(p.topic ? { articleSection: p.topic } : {}),
    image: size ? { "@type": "ImageObject", url: SITE + p.cover, width: size.width, height: size.height } : picture(p).url,
    author: AUTHOR ? { "@type": "Person", name: AUTHOR.name, jobTitle: AUTHOR.role, image: SITE + AUTHOR.photo, sameAs: AUTHOR.links.map((l) => l.href) } : us, publisher: us,
  };
  return (
    <Frame at="/blog" data={[breadcrumbs("/blog", { name: p.title, path: `/blog/${p.slug}` }), article]}>
      <Article {...p} related={relatedTo(p, all).map(cardOf)} live={liveAddresses(all)} />
    </Frame>
  );
}
