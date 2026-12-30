// What makes an article easy to find, checked while someone edits it. Safe for browser code.
export type ArticleText = { phrase: string; title: string; description: string; body: string };
export type ArticleCheck = { id: string; ok: boolean; text: string };

const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const SMALL = new Set("a an the of for to in on at and or is are be do does did how what why when which who where can i my your you it with from by vs".split(" "));
/** The words of a search that carry its meaning. */
const main = (phrase: string) => { const all = words(phrase); const kept = all.filter((w) => !SMALL.has(w)); return kept.length ? kept : all; };
/** Most of the search's own words are in the text. Plurals and endings may differ. */
export function covers(text: string, phrase: string): boolean {
  const has = words(text);
  const want = main(phrase);
  return want.length > 0 && want.filter((w) => has.some((h) => h === w || (w.length > 3 && h.length > 3 && (h.startsWith(w.slice(0, -1)) || w.startsWith(h.slice(0, -1)))))).length >= Math.ceil(want.length * 0.7);
}

export const wordCount = (body: string) => words(body.replace(/\]\([^)]*\)/g, "]")).length;

export function checkArticle(a: ArticleText): ArticleCheck[] {
  const opening = a.body.replace(/^#.*$/gm, "").trim().split(/\s+/).slice(0, 80).join(" ");
  const headings = a.body.match(/^##\s+\S/gm)?.length ?? 0;
  const links = a.body.match(/\]\(https?:\/\//g)?.length ?? 0;
  const n = wordCount(a.body);
  const is = (id: string, ok: boolean, yes: string, no: string) => ({ id, ok, text: ok ? yes : no });
  return [
    is("title", covers(a.title, a.phrase), "The title uses the search's words", "Use the search's words in the title"),
    is("title-length", a.title.length > 0 && a.title.length <= 60, "The title is short enough to show in full", a.title ? `Shorten the title: ${a.title.length} characters, and results usually cut after about 60` : "Add a title"),
    is("description", a.description.length >= 50 && a.description.length <= 160, "The description fits under the title in results", a.description ? `Aim for 50 to 160 characters in the description. It has ${a.description.length}` : "Add a description"),
    is("opening", covers(opening, a.phrase), "It starts with the answer to the search", "Answer the search in the first lines"),
    is("headings", headings >= 2, `${headings} headings split it into parts`, "Split it into parts with ## headings"),
    is("links", links > 0, "It links to a page of yours", "Link to a page on your own site that goes further"),
    is("length", n >= 300, `${n} words`, `Only ${n} words. Check that it answers the search in full`),
  ];
}

export const slugOf = (title: string) => title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 70).replace(/-+$/, "");

/** The parts of an article: what comes before the first heading, then each ## heading with its text. */
export function sections(body: string): { heading: string; text: string }[] {
  return body.split(/^(?=## )/m).filter((x) => x.trim()).map((text) => ({ heading: text.match(/^## +(.+)/)?.[1].trim() ?? "", text }));
}
