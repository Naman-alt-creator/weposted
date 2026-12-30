// The thinking part of the AEO agent: do a brand's own pages answer what people ask, and what should they say?
import { z } from "zod";
import type { OwnAnswer } from "@/db/schema";
import { ask } from "./ask";
import { addedFacts } from "./meaning";
import { asPages, clean, flat, type Page } from "./search";
import { RULES, voice, type Brand } from "./writer";

const Questions = z.object({ questions: z.array(z.string()).describe("Each under 100 characters, written the way people type.") });

/** What people ask about a product like this one, before and while they decide. Real searches from Google come first. */
export async function peopleAsk(b: Brand, name: string, pages: Page[], searched: string[], many: number): Promise<string[]> {
  const d = await ask({
    workspaceId: b.workspaceId, task: "topics", role: "checker", effort: "medium", shape: Questions,
    system: `You work out what people want to know before they buy from or sign up with a company, and look for on its website.\n${RULES}`,
    prompt: `Write ${many} questions this company's own website should answer, the most useful first.
- The kind people type into Google or ask an assistant: what it is, what it costs, who it suits, how it works, how long it takes, whether it works with something, how it differs from another way of doing it.
- Each has one short answer. Leave out questions only an outsider can judge, such as "what is the best …".
- Name the company where people would, as in "how much does ${name} cost". Mix those with questions about the subject itself.
${searched.length ? `- Google showed this site for these searches. Use the ones that ask something, in words close to theirs: ${searched.map((q) => `"${q.slice(0, 120)}"`).join("; ")}\n` : ""}<company>${name}</company>
${asPages(pages)}`,
  });
  return [...new Map(d.questions.map((q) => clean(q, 200)).filter(Boolean).map((q) => [flat(q), q])).values()].slice(0, many);
}

const Found = z.object({ answers: z.array(z.object({
  number: z.int(),
  fit: z.enum(["direct", "buried", "missing"]).describe("direct: a page answers it in one to three sentences, near a heading or opening about that question. buried: the answer is there, but spread out, half said or far from where someone would look. missing: no page answers it."),
  page: z.string().describe("The url of the page that answers it. When missing: the url where the answer belongs best."),
  quote: z.string().describe("The words on that page that answer it, copied exactly, under 50 words. Empty when missing."),
  heading: z.string().describe("A heading that asks the question, under 70 characters."),
  answer: z.string().describe("The answer to put under that heading: 25 to 60 words of plain text. Empty when the pages don't hold the facts for it."),
  need: z.string().describe("When answer is empty or leaves something out: the fact only the company can add, in one short sentence. Otherwise empty."),
})) });

/** Look for each question's answer on their pages. An answer counts only when the words quoted are really there. */
export async function findAnswers(b: Brand, name: string, pages: Page[], questions: string[]): Promise<OwnAnswer[]> {
  const d = await ask({
    workspaceId: b.workspaceId, task: "aeo", role: "writer", effort: "medium", shape: Found,
    system: `You check whether a company's website answers what people ask, and write the short answers it lacks.\n${RULES}\n${voice(b)}`,
    prompt: `For each question, find where these pages answer it. Then write the answer the page should give.
- The answer comes first and can be understood on its own: it names ${name} or the subject instead of "it" or "we". No introduction, no sales talk.
- Every fact in it is on these pages. If they don't say, leave the answer empty and say what is needed. Never guess a price, a number, a date or a promise.
- Judge what is written, not what could be concluded from it.
<questions>\n${questions.map((q, i) => `${i + 1}. ${q}`).join("\n")}\n</questions>
${asPages(pages)}`,
  });
  const all = pages.map((p) => `${p.url}\n${p.text}`).join("\n\n");
  return questions.map((question, i): OwnAnswer => {
    const a = d.answers.find((x) => x.number === i + 1);
    if (!a) return { question, fit: "missing", page: "", quote: "", answer: "", heading: question, need: "", notes: [] };
    const told = pages.find((p) => p.url === a.page) ?? null;
    const quoted = a.fit !== "missing" && flat(a.quote).length > 8 ? [told, ...pages].find((p) => p && flat(p.text).includes(flat(a.quote))) : null;
    const answer = clean(a.answer, 600);
    return {
      question, fit: quoted ? a.fit : "missing", page: quoted?.url || told?.url || "", quote: quoted ? clean(a.quote, 500) : "",
      answer, heading: clean(a.heading, 120) || question, need: clean(a.need, 300), notes: answer ? addedFacts(all, { title: "", text: answer, parts: [] }, "your pages") : [],
    };
  });
}
