// Template output for trying WePosted without an API key. It only rearranges the person's own words.
import type { VersionContent } from "@/db/schema";
import type { Format, Platform } from "@/platforms/types";

const paragraphs = (t: string) => t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
const sentences = (t: string) => t.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];

function fit(text: string, max: number, measure: (t: string) => number): string {
  if (measure(text) <= max) return text;
  let out = "";
  for (const s of sentences(text)) {
    if (measure(`${out} ${s}`.trim()) > max) break;
    out = `${out} ${s}`.trim();
  }
  if (out) return out;
  const chars = [...text];
  while (chars.length && measure(`${chars.join("")}…`) > max) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

function chunks(text: string, max: number, measure: (t: string) => number): string[] {
  const out: string[] = [];
  for (const s of sentences(text)) {
    const last = out.at(-1);
    if (last !== undefined && measure(`${last} ${s}`) <= max) out[out.length - 1] = `${last} ${s}`;
    else out.push(fit(s, max, measure));
  }
  return out;
}

export function demoAdapt(p: Platform, f: Format, original: { title: string; body: string }): VersionContent {
  const max = f.maxText ?? p.maxText;
  const chars = (t: string) => [...t].length;
  const title = fit(original.title || (sentences(original.body)[0] ?? "Untitled"), original.title ? (p.maxTitle ?? Infinity) : Math.min(80, p.maxTitle ?? 80), chars);
  if (f.body === "thread") {
    const parts = chunks(original.body, max, p.measure).slice(0, 25);
    return { title: "", text: "", parts: parts.length > 1 ? parts : [parts[0] ?? "", "What would you add?"] };
  }
  const text = fit(p.titleRequired?.includes(f.id) ? original.body : paragraphs(original.body).join("\n\n"), max, p.measure);
  return { title: p.titleRequired?.includes(f.id) ? title : "", text, parts: f.body === "outline" ? sentences(original.body).slice(0, 8) : [] };
}

export function demoWrite(topic: string): { title: string; body: string } {
  return { title: topic.slice(0, 80), body: `${topic}\n\nHere is the point I want to make about it, and why it matters to the people I work with.\n\nWhat has your experience been?` };
}

/** Without AI, the longest lines stand in for the most interesting ones. */
export function demoIdeas(notes: string, used: (title: string) => boolean = () => false): { title: string; angle: string; lines: string[] }[] {
  const lines = notes.split("\n").map((l) => l.replace(/^[\s\-*•#]+/, "").trim()).filter((l) => l.length > 15);
  return [...new Set(lines)].sort((a, b) => b.length - a.length).map((l) => ({ title: fit(l, 90, (t) => [...t].length), angle: "", lines: [l] })).filter((i) => !used(i.title)).slice(0, 5);
}

export function demoEdit(action: string, text: string): string[] {
  const s = sentences(text);
  switch (action) {
    case "shorten": return [s.slice(0, Math.max(1, Math.ceil(s.length / 2))).join(" ")];
    case "hooks": return [s[0] ?? text, `A thought on this: ${s[0] ?? text}`, `Most people skip this part. ${s[0] ?? text}`];
    case "hashtags": return [...new Set((text.toLowerCase().match(/\p{L}{6,}/gu) ?? []))].slice(0, 5).map((w) => `#${w}`);
    case "captions": return [s.slice(0, 2).join(" "), s[0] ?? text];
    default: return [paragraphs(text).join("\n\n")];
  }
}
