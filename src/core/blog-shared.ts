// What the blog's pages and its writing screen both need. Safe in the browser: nothing here reads the database.

/** In the order the filters show them. */
export const TOPICS = ["Strategy", "Writing", "Channels", "Scheduling", "Results", "Building WePosted"] as const;
export const slugify = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");

/** A picture added in the writing screen. The address holds its size, so the page keeps its place while the picture loads. */
const MEDIA = /^\/blog\/media\/([0-9a-f-]{36})-(\d{1,5})x(\d{1,5})$/;
export const mediaOf = (src: string) => { const m = src.match(MEDIA); return m && { id: m[1], width: Number(m[2]), height: Number(m[3]) }; };
export const MAX_IMAGE = 5_000_000;
export const DESCRIPTION_MAX = 160;

export type BlogPost = {
  id: string; slug: string; title: string; description: string; body: string; topic: string; cover: string;
  status: "draft" | "published"; publishedAt: string | null; oldSlugs: string[]; createdAt: string; updatedAt: string;
};
export type Card = Pick<BlogPost, "slug" | "title" | "topic" | "cover" | "publishedAt">;
export type Stage = "draft" | "scheduled" | "live";
export const stageOf = (p: Pick<BlogPost, "status" | "publishedAt">, now = Date.now()): Stage => (p.status === "draft" || !p.publishedAt ? "draft" : Date.parse(p.publishedAt) > now ? "scheduled" : "live");
/** People may have seen it, so its address must keep working even while it's back in drafts. */
export const everLive = (p: Pick<BlogPost, "publishedAt">, now = Date.now()) => Boolean(p.publishedAt) && Date.parse(p.publishedAt!) <= now;

/** Its address stays put. Also while a post that was out before waits for a new date. */
export const addressIsFixed = (p: Pick<BlogPost, "publishedAt" | "slug" | "oldSlugs">) => everLive(p) || p.oldSlugs.includes(p.slug);

/** Up to three others: the same topic first, then the newest. `all` is newest first. */
export const relatedTo = (post: { slug: string; topic: string }, all: Card[]) => {
  const others = all.filter((p) => p.slug !== post.slug);
  return [...others.filter((p) => post.topic && p.topic === post.topic), ...others.filter((p) => !post.topic || p.topic !== post.topic)].slice(0, 3);
};
export const cardOf = ({ slug, title, topic, cover, publishedAt }: Card): Card => ({ slug, title, topic, cover, publishedAt });
export const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Colours for the picture people see when a post without a cover is shared. The same as the light theme. */
export const CARD_LOOK = { paper: "#F7F6F3", ink: "#1F1E1C", soft: "#66635D" };
