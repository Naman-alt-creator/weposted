// A blog post as readers see it. The writing screen's preview uses this too, so the two always match. Nothing here reads the database.
import { AUTHOR } from "@/core/author";
import { dayOf, type Card } from "@/core/blog-shared";
import { End } from "@/ui/end";
import { Mark } from "@/ui/icons";
import s from "./blog.module.css";
import { anchors, Blocks, minutes, parse, Picture, plain, takeaways } from "./markdown";

/** A post's picture, or a quiet tile with its topic so posts without one line up with the others. */
export const Thumb = ({ post }: { post: Pick<Card, "cover" | "topic"> }) => <span className={s.thumb}>{post.cover ? <Picture src={post.cover} alt="" sizes="(max-width: 700px) 100vw, 380px" /> : <span aria-hidden>{post.topic || "WePosted"}</span>}</span>;

export const By = ({ size }: { size: number }) => (
  <span className={s.by}>{AUTHOR ? <img src={AUTHOR.photo} width={size} height={size} alt="" /> : <span className={s.us} style={{ width: size, height: size }}><Mark /></span>}<b>{AUTHOR?.name ?? "WePosted"}</b></span>
);

export type ArticleProps = { title: string; description: string; body: string; topic: string; cover: string; publishedAt: string | null; updatedAt: string | null; related: Card[]; live: readonly string[] };

export function Article({ title, description, body, topic, cover, publishedAt, updatedAt, related, live }: ArticleProps) {
  const blocks = parse(body), ids = anchors(blocks), { top, rest } = takeaways(blocks), out = new Set(live);
  const parts = rest.filter((b) => b.kind === "h" && b.level === 2);
  const later = publishedAt && updatedAt && dayOf(updatedAt) !== dayOf(publishedAt) && updatedAt > publishedAt;
  return (
    <>
      <article className={s.article}>
        <header className={s.head}>
          <a className={s.topic} href={topic ? `/blog?topic=${encodeURIComponent(topic)}` : "/blog"}>{topic || "Blog"}</a>
          <h1>{title || "Untitled post"}</h1>
          {description && <p className={s.dek}>{description}</p>}
          <p className={s.facts}><By size={28} />{publishedAt && <time dateTime={publishedAt}>{dayOf(publishedAt)}</time>}<span>{minutes(body)} min read</span>{later && <span>Updated {dayOf(updatedAt)}</span>}</p>
        </header>
        {cover && <div className={s.cover}><Picture src={cover} alt="" sizes="(max-width: 1150px) 100vw, 1104px" eager /></div>}
        <div className={s.body}>
          {parts.length > 1 && <nav className={s.toc} aria-label="In this post"><b>In this post</b><ol>{parts.map((b, i) => <li key={i}><a href={`#${ids.get(b)}`}>{plain((b as { text: string }).text)}</a></li>)}</ol></nav>}
          <div className={s.text}>
            {top.length > 0 && <section className={s.takeaways} aria-labelledby={ids.get(blocks[0])}><h2 id={ids.get(blocks[0])}>Key takeaways</h2><div className={s.prose}><Blocks blocks={top} live={out} /></div></section>}
            <div className={s.prose}><Blocks blocks={rest} ids={ids} live={out} /></div>
            {AUTHOR && <aside className={s.author} aria-label="About the author">
              <img src={AUTHOR.photo} width={64} height={64} alt="" />
              <div><b>{AUTHOR.name}</b><span>{AUTHOR.role}</span><p>{AUTHOR.bio}</p>{AUTHOR.links.length > 0 && <p className={s.links}>{AUTHOR.links.map((l) => <a key={l.href} href={l.href} target="_blank" rel="me noopener">{l.label}</a>)}</p>}</div>
            </aside>}
          </div>
        </div>
      </article>
      {related.length > 0 && <section className={s.more}><h2>Read next</h2><Cards posts={related} /></section>}
      <End title="Get a strategy from your website" text="Paste your website and read what WePosted would post for you, before you connect anything." />
    </>
  );
}

export const Cards = ({ posts }: { posts: (Card & { description?: string; minutes?: number })[] }) => (
  <ul className={s.cards}>{posts.map((p) => (
    <li key={p.slug}><a href={`/blog/${p.slug}`}>
      <Thumb post={p} />
      <span className={s.meta}>{p.publishedAt && <time dateTime={p.publishedAt}>{dayOf(p.publishedAt)}</time>}{p.minutes && <span>{p.minutes} min read</span>}</span>
      <b>{p.title}</b>
      {p.description && <span className={s.sum}>{p.description}</span>}
    </a></li>
  ))}</ul>
);
