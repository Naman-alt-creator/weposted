// A content strategy from what someone's own pages, profiles and words say. Every post idea must quote a line that is really there.
import { z } from "zod";
import type { Plan } from "@/db/schema";
import { aiMode, ask } from "./ask";
import { demoIdeas } from "./demo";
import { grounded, writerSystem, type Brand } from "./writer";

const IdeaShape = z.object({
  topic: z.string().describe("The exact name of one of the topics."),
  title: z.string().describe("What the post would say, as one plain sentence under 90 characters."),
  angle: z.string().describe("One sentence: why a reader who has never heard of them would care."),
  lines: z.array(z.string()).max(4).describe("1-4 lines copied word for word from the pages. The idea rests on these."),
});

const Drafted = z.object({
  about: z.string().describe("1-2 sentences: who this is and what they do."),
  audience: z.string().describe("1 sentence: who they want to reach, as specific as the pages allow."),
  tone: z.string().describe("1 sentence on how they sound, based on the wording of the pages."),
  message: z.string().describe("One plain sentence: the single thing they should be known for. A point of view, not a slogan."),
  topics: z.array(z.object({
    name: z.string().describe("2-4 words, such as Building in public."),
    why: z.string().describe("One sentence: why this audience cares, and why this person can speak about it."),
  })).max(4),
  perWeek: z.int().min(2).max(5).describe("Posts a week they could keep up, given how much there is to say."),
  ideas: z.array(IdeaShape).max(5),
});

const clip = (t: string, max: number) => t.trim().slice(0, max);

const IDEA_RULES = `- Each idea is about one thing and rests on something specific in the pages: a decision, a problem they solve, a trade-off, a detail others skip. No product announcements in disguise, and no idea that would fit any other company.
- Titles, angles and reasons must not claim anything the pages don't say. Don't predict results.
- Put the strongest idea first.`;
/** Only said when they answered, so it never sends the AI looking for answers that aren't there. */
const aimRules = (b: Brand) => [
  b.goals.length && "- Choose topics and ideas that serve what they want from posting.",
  b.contentTypes.length && "- Spread the ideas over the kinds of posts they want to publish, as far as the pages support it. A kind the pages say nothing about gets no idea.",
].filter(Boolean).map((l) => `\n${l}`).join("");
const asPages = (pages: { url: string; text: string }[]) => pages.map((p) => (p.url ? `<page url=${JSON.stringify(p.url)}>\n${p.text}\n</page>` : `<page from="their own words, written for you">\n${p.text}\n</page>`)).join("\n");

/** The ideas whose quoted lines are really on the pages, filed under a topic that exists. */
const keep = (found: z.infer<typeof IdeaShape>[], text: string, topics: Plan["topics"]): Plan["ideas"] => {
  const named = (name: string) => topics.find((t) => t.name.toLowerCase() === name.trim().toLowerCase())?.name ?? "";
  return grounded(found, text).map((i) => ({ topic: named(i.topic), title: clip(i.title, 300), angle: clip(i.angle, 400), lines: i.lines }));
};

const bare = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const sameIdea = (a: string, b: string) => bare(a) === bare(b);

/** New ideas from the same pages, once the first ones are used. `past` is what has been written about already. */
export async function moreIdeas(b: Brand, plan: Plan, pages: { url: string; text: string }[], past: string[], want: number, results: { topic: string; score: number }[] = []): Promise<Plan["ideas"]> {
  const text = pages.map((p) => p.text).join("\n\n");
  const used = (title: string) => past.some((t) => sameIdea(t, title));
  if (aiMode() === "demo") return demoIdeas(text, used).slice(0, want).map((i) => ({ ...i, topic: "" }));
  const better = results.filter((r) => r.score >= 1.1).map((r) => r.topic);
  const d = await ask({
    workspaceId: b.workspaceId, task: "week", role: "writer", shape: z.object({ ideas: z.array(IdeaShape).max(5) }),
    system: `You plan social media content for one person or company, using only their own public pages.\n${writerSystem(b)}`,
    prompt: `Find up to ${want} new post ideas for next week in these pages. Fewer strong ideas are better than weak ones, and none is a fine answer.
${IDEA_RULES}
- Don't repeat what they already wrote about, not even from another angle: another point has to carry the post.${aimRules(b)}${better.length ? `\n- Their readers engaged most with: ${better.join(", ")}. Where ideas are equally strong, prefer these, but don't give up the other topics.` : ""}
<topics>\n${plan.topics.map((t) => `${t.name}: ${t.why}`).join("\n")}\n</topics>
<already_written>\n${past.slice(0, 80).map((t) => `- ${t}`).join("\n") || "Nothing yet."}\n</already_written>
${asPages(pages)}`,
  });
  return keep(d.ideas, text, plan.topics).filter((i) => !used(i.title)).slice(0, want);
}

export async function draftPlan(b: Brand, pages: { url: string; text: string }[]): Promise<Plan> {
  const text = pages.map((p) => p.text).join("\n\n");
  if (aiMode() === "demo") {
    const about = pages.find((p) => !p.url)?.text ?? text.match(/^Description: (.+)$/m)?.[1] ?? text.match(/^Title: (.+)$/m)?.[1] ?? "";
    return { about: clip(about, 2000), audience: "", tone: "", message: "", topics: [], perWeek: 3, ideas: demoIdeas(text).map((i) => ({ ...i, topic: "" })) };
  }
  const d = await ask({
    workspaceId: b.workspaceId, task: "strategy", role: "writer", shape: Drafted,
    system: `You plan social media content for one person or company, using only their own public pages.
${writerSystem({ ...b, about: "", audience: "", tone: "", message: "" })}`,
    prompt: `Read these pages and draft a short content strategy, with 5 post ideas for the first week.
- Describe who they are, who they want to reach and how they sound. Leave a field empty if the pages don't show it. Where their own words and a page disagree, their own words win.
- Some pages may be a profile with their latest posts. Judge how they sound from the posts they wrote, and ignore posts by others.
- Pick 3 or 4 topics they can speak about from real work, not broad themes any company could pick.
${IDEA_RULES}${aimRules(b)}
${asPages(pages)}`,
  });
  const topics = d.topics.map((t) => ({ name: clip(t.name, 60), why: clip(t.why, 400) })).filter((t) => t.name);
  return {
    about: clip(d.about, 2000), audience: clip(d.audience, 1000), tone: clip(d.tone, 1000), message: clip(d.message, 300), topics, perWeek: d.perWeek,
    ideas: keep(d.ideas, text, topics),
  };
}
