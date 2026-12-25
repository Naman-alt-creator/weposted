// A content strategy from what someone's own pages say. Every post idea must quote a line that is really there.
import { z } from "zod";
import type { Plan } from "@/db/schema";
import { aiMode, ask } from "./ask";
import { demoIdeas } from "./demo";
import { grounded, writerSystem, type Brand } from "./writer";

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
  ideas: z.array(z.object({
    topic: z.string().describe("The exact name of one of the topics."),
    title: z.string().describe("What the post would say, as one plain sentence under 90 characters."),
    angle: z.string().describe("One sentence: why a reader who has never heard of them would care."),
    lines: z.array(z.string()).max(4).describe("1-4 lines copied word for word from the pages. The idea rests on these."),
  })).max(5),
});

const clip = (t: string, max: number) => t.trim().slice(0, max);

export async function draftPlan(b: Brand, pages: { url: string; text: string }[]): Promise<Plan> {
  const text = pages.map((p) => p.text).join("\n\n");
  if (aiMode() === "demo") {
    const about = text.match(/^Description: (.+)$/m)?.[1] ?? text.match(/^Title: (.+)$/m)?.[1] ?? "";
    return { about: clip(about, 2000), audience: "", tone: "", message: "", topics: [], perWeek: 3, ideas: demoIdeas(text).map((i) => ({ ...i, topic: "" })) };
  }
  const d = await ask({
    workspaceId: b.workspaceId, task: "strategy", role: "writer", shape: Drafted,
    system: `You plan social media content for one person or company, using only their own public pages.
${writerSystem({ ...b, about: "", audience: "", tone: "", message: "" })}`,
    prompt: `Read these pages and draft a short content strategy, with 5 post ideas for the first week.
- Describe who they are, who they want to reach and how they sound. Leave a field empty if the pages don't show it.
- Pick 3 or 4 topics they can speak about from real work, not broad themes any company could pick.
- Each idea is about one thing and rests on something specific in the pages: a decision, a problem they solve, a trade-off, a detail others skip. No product announcements in disguise, and no idea that would fit any other company.
- Titles, angles and reasons must not claim anything the pages don't say. Don't predict results.
- Put the strongest idea first.
${pages.map((p) => `<page url=${JSON.stringify(p.url)}>\n${p.text}\n</page>`).join("\n")}`,
  });
  const topics = d.topics.map((t) => ({ name: clip(t.name, 60), why: clip(t.why, 400) })).filter((t) => t.name);
  const named = (name: string) => topics.find((t) => t.name.toLowerCase() === name.trim().toLowerCase())?.name ?? "";
  return {
    about: clip(d.about, 2000), audience: clip(d.audience, 1000), tone: clip(d.tone, 1000), message: clip(d.message, 300), topics, perWeek: d.perWeek,
    ideas: grounded(d.ideas, text).map((i) => ({ topic: named(i.topic), title: clip(i.title, 300), angle: clip(i.angle, 400), lines: i.lines })),
  };
}
