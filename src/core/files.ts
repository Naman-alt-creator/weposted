// What the agents know about a brand, as Markdown files anyone can read. Made from the settings each time, so a file never says something the agents don't follow.
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { hasPlatform, platform } from "@/platforms";
import { AppError } from "./errors";
import { spelledOut } from "./rules";
import { getBrand } from "./versions";

type Section = [heading: string, body: string | string[] | undefined];
/** `edit` is the page of the app where its contents are changed. `waiting` means it shows a strategy nobody approved yet, which the agents don't follow. */
export type ContextFile = { name: string; title: string; about: string; edit: string; empty: boolean; waiting: boolean; markdown: string };

const bullets = (items: string[]) => items.map((x) => `- ${x.replace(/\s*\n\s*/g, " ")}`).join("\n");
const cell = (t: string) => t.replace(/\s+/g, " ").replace(/\|/g, "/").trim() || "–";
const table = (heads: string[], rows: string[][]) => (rows.length ? [heads, heads.map(() => "---"), ...rows].map((r) => `| ${r.map(cell).join(" | ")} |`).join("\n") : undefined);
const EFFORT = { low: "Low", medium: "Medium", high: "High" };
const quote = (s: string) => s.trim().split("\n").map((l) => `> ${l}`).join("\n");

function file(name: string, title: string, about: string, edit: string, sections: Section[], waiting = false): ContextFile {
  const said = sections.map(([heading, body]) => [heading, (Array.isArray(body) ? bullets(body) : body ?? "").trim()]).filter(([, body]) => body);
  return { name: `${name}.md`, title, about, edit, empty: !said.length, waiting: waiting && said.length > 0, markdown: [`# ${title}`, ...said.map(([heading, body]) => (heading ? `## ${heading}\n\n${body}` : body))].join("\n\n") + "\n" };
}

export async function contextFiles(workspaceId: string): Promise<ContextFile[]> {
  const db = await getDb();
  const [brand, [workspace], [strategy]] = await Promise.all([
    getBrand(workspaceId),
    db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId)),
    db.select().from(schema.strategies).where(eq(schema.strategies.workspaceId, workspaceId)),
  ]);
  const plan = strategy?.plan, open = Boolean(plan && !strategy.approvedAt);
  // Until a strategy is approved, the agents follow what the person wrote. Its own words only fill the gaps, marked as waiting.
  const [about, audience, tone] = [brand.about || plan?.about, brand.audience || plan?.audience, brand.tone || plan?.tone];
  const message = brand.message || plan?.message;
  const rules = Object.keys(brand.channelRules).filter(hasPlatform).map((id) => [id, spelledOut(brand, id)] as const).filter(([, r]) => r);
  const [voice, own] = ["/settings/brand-voice", "/strategy"];
  return [
    file("product-information", "Product information", "Who you are and what you do", open && !brand.about ? own : `${voice}#about`, [["", about], ["What kind of product it is", plan?.category], ["How it makes money", plan?.model], ["What it does", plan?.features], ["What it asks visitors to do", plan?.cta], ["Where the customers are", brand.market], ["Website", brand.website ?? undefined], ["Pages it was drafted from", strategy?.pages]], open && !brand.about && !!about),
    file("positioning", "Positioning", "What to be known for, and by whom", own, [["What to be known for", message], ["Who it's for", audience], ["Where they are", brand.market], ["Why someone picks you", plan?.position]], open && ((!!message && !brand.message) || (!!audience && !brand.audience))),
    file("competitors", "Competitors", "Who buyers compare you with, and how you differ", own, (plan?.rivals ?? []).map((r): Section => [r.name, [r.about, r.differs && `**How you differ:** ${r.differs}`, r.link].filter(Boolean).join("\n\n")]), open),
    file("marketing-strategy", "Marketing strategy", "Who to win, what to tell them and where to start", own, [
      ["Who to win first", plan?.customers?.map((c) => [`**${c.who.replace(/\.$/, "")}.**`, c.now, c.trigger && `What makes them look: ${c.trigger}`].filter(Boolean).join(" "))],
      ["What to tell them", plan?.messages && table(["Who", "What to say", "What backs it up"], plan.messages.map((m) => [m.who, m.say, m.proof]))],
      ["When they hesitate", plan?.doubts?.map((d) => `**${d.doubt}** ${d.answer}`)],
      ["Where to spend your time", plan?.channels && table(["Where", "Why", "Effort"], plan.channels.map((c) => [c.name, c.why, EFFORT[c.effort]]))],
      ["What you do already", brand.doesNow], ["What to do first", plan?.marketing],
      ["The first four weeks", plan?.month?.map((w, i) => [`### Week ${i + 1}: ${w.focus}`, bullets(w.steps)].filter(Boolean).join("\n\n")).join("\n\n")],
    ], open),
    file("content-strategy", "Content strategy", "Goals, topics, ideas and how often to post", plan ? own : `${voice}#goals`, [
      ["What posting is for", brand.goals],
      ["Kinds of posts", brand.contentTypes],
      ["How often", plan && `${plan.perWeek} ${plan.perWeek === 1 ? "post" : "posts"} a week`],
      ["Topics", plan?.topics.map((t) => (t.why ? `**${t.name}** ${t.why}` : `**${t.name}**`))],
      ["Post ideas, best first", plan?.ideas.map((i) => `${i.title}${i.postId ? " (written)" : ""}`)],
    ], open),
    file("brand-voice", "Brand voice", "How you sound, with examples", open && !brand.tone ? own : voice, [
      ["How you sound", tone], ["Rules it follows", plan?.voice], ["Tone", brand.tones.join(", ")], ["Words to use", brand.useWords.join(", ")], ["Never say", brand.bannedWords.join(", ")],
      ["What to ask readers to do", brand.callToAction], ["Posts that sound like you", brand.samples.map(quote).join("\n\n")],
    ], open && !brand.tone && !!tone),
    file("content-pillars", "Content pillars", "The topics you keep coming back to", "/settings/pillars", [["", workspace.pillars]]),
    file("channel-rules", "Channel rules", "What each agent must follow", rules.length === 1 && !brand.instructions ? `/agents/${rules[0][0]}` : "/context#instructions", [["Every channel", brand.instructions], ...rules.map(([id, r]): Section => [platform(id).name, r])]),
    file("learned-from-edits", "Learned from your edits", "What your changes to drafts have in common", `${voice}#learned`, [["", brand.lessons]]),
    file("signatures", "Signatures", "Closing lines you can add to a post", "/settings/signatures", workspace.signatures.map((s): Section => [s.name, s.text])),
  ];
}

/** By its name, with or without the .md. */
export async function contextFile(workspaceId: string, name: string) {
  const found = (await contextFiles(workspaceId)).find((f) => f.name === `${name.toLowerCase().replace(/\.md$/, "")}.md`);
  if (!found) throw new AppError("not_found", "There's no file with that name.");
  return found;
}
