// Pure rules: does this version meet the platform's requirements? No database, no network.
import { z } from "zod";
import type { Issue, VersionContent } from "@/db/schema";
import { formatOf, platform } from "./index";
import { countChars, hashtags, links, mentions } from "./text";
import type { MediaInfo } from "./types";

/** "An" before a vowel sound: an Instagram post, an X post. */
export const withA = (name: string) => `${/^([aeiou]|X\b)/i.test(name) ? "An" : "A"} ${name}`;

export function findBannedWords(text: string, banned: string[]): string[] {
  return banned.filter((w) => {
    const word = w.trim().toLowerCase();
    if (!word) return false;
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "u").test(text.toLowerCase());
  });
}

const MB = (n: number) => `${Math.round(n / 1e6)} MB`;

export function checkVersion(v: { platform: string; format: string; content: VersionContent; media: MediaInfo[]; settings?: Record<string, unknown>; bannedWords?: string[] }): {
  issues: Issue[];
  counts: { length: number; max: number }[];
} {
  const p = platform(v.platform);
  const f = formatOf(p, v.format);
  const issues: Issue[] = [];
  const block = (code: string, message: string) => issues.push({ level: "block", code, message });
  const warn = (code: string, message: string) => issues.push({ level: "warn", code, message });

  // What actually gets published: a thread's parts, otherwise the text. Outline parts are only a guide.
  const texts = f.body === "thread" ? v.content.parts : [v.content.text];
  const counts = texts.map((t) => ({ length: p.measure(t), max: f.maxText ?? p.maxText }));
  counts.forEach((c, i) => {
    if (c.length > c.max) block("too_long", `${f.body === "thread" ? `Post ${i + 1}` : "The text"} is ${c.length} characters. ${p.name} allows ${c.max}.`);
  });
  if (f.body === "thread") {
    if (texts.length < 2) block("thread_short", "A thread needs at least 2 posts.");
    if (texts.length > 25) block("thread_long", "Keep a thread to 25 posts or fewer.");
    texts.forEach((t, i) => { if (!t.trim()) block("empty", `Post ${i + 1} is empty.`); });
  } else if (!v.content.text.trim() && !v.media.length) block("empty", "There is nothing to publish yet.");
  if (p.titleRequired?.includes(f.id) && !v.content.title.trim()) block("no_title", `${withA(f.name.toLowerCase())} needs a title.`);
  if (p.maxTitle && countChars(v.content.title) > p.maxTitle) block("title_long", `The title is ${countChars(v.content.title)} characters. ${p.name} allows ${p.maxTitle}.`);

  const settings = p.settings?.safeParse(v.settings ?? {});
  for (const e of settings?.error?.issues ?? []) {
    const key = String(e.path[0] ?? "");
    const about = (z.toJSONSchema(p.settings!, { io: "input" }).properties as Record<string, { title?: string }>)?.[key]?.title ?? key;
    block("settings", v.settings?.[key] ? `${p.name} setting "${about}": ${e.message}` : `Choose "${about}" for ${p.name}.`);
  }

  const all = texts.join("\n");
  if (p.maxHashtags && hashtags(all).length > p.maxHashtags) block("hashtags", `${p.name} allows ${p.maxHashtags} hashtags.`);
  if (p.maxMentions && mentions(all).length > p.maxMentions) block("mentions", `${p.name} allows ${p.maxMentions} mentions.`);
  if (p.maxLinks && texts.some((t) => links(t).length > p.maxLinks!)) block("links", `${p.name} allows ${p.maxLinks} links in a post.`);
  for (const w of findBannedWords([v.content.title, all].join("\n"), v.bannedWords ?? [])) warn("banned_word", `Uses "${w}", which is on your avoid list.`);

  const { min, max, kinds } = f.media;
  const label = `${p.name} ${f.name.toLowerCase()}`;
  if (v.media.length < min) block("media_missing", `${withA(label)} needs ${min === max ? min : `at least ${min}`} ${kinds.join(" or ")} file${min === 1 ? "" : "s"}.`);
  if (v.media.length > max) block("media_many", `${withA(label)} takes at most ${max} file${max === 1 ? "" : "s"}.`);
  const r = p.mediaRules;
  for (const m of v.media) {
    if (!kinds.includes(m.kind)) { block("media_kind", `${withA(label)} can't include a ${m.kind}.`); continue; }
    if (m.kind === "image") {
      if (!r.imageMimes.includes(m.mime)) block("media_type", `${p.name} doesn't accept ${m.mime.split("/")[1].toUpperCase()} images.`);
      if (m.bytes > r.maxImageBytes) block("media_size", `Images for ${p.name} must be under ${MB(r.maxImageBytes)}.`);
      if (r.aspect && m.width && m.height && (m.width / m.height < r.aspect[0] - 0.01 || m.width / m.height > r.aspect[1] + 0.01)) {
        block("media_shape", `This ${m.width}×${m.height} image is too ${m.width > m.height ? "wide" : "tall"} for ${p.name}. Crop it first.`);
      }
    }
    if (m.kind === "video") {
      if (!r.videoMimes.includes(m.mime)) block("media_type", `${p.name} doesn't accept ${m.mime.split("/")[1].toUpperCase()} videos.`);
      if (m.bytes > r.maxVideoBytes) block("media_size", `Videos for ${p.name} must be under ${MB(r.maxVideoBytes)}.`);
      if (r.videoMs && m.durationMs !== null && (m.durationMs < r.videoMs[0] || m.durationMs > r.videoMs[1])) {
        block("media_length", `Videos for ${p.name} must be between ${Math.ceil(r.videoMs[0] / 1000)} seconds and ${Math.round(r.videoMs[1] / 60_000)} minutes.`);
      }
    }
    if (m.kind === "document" && m.bytes > 100_000_000) block("media_size", "Documents must be under 100 MB.");
  }
  if (v.media.length > 1) {
    if (r.videoAlone && v.media.some((m) => m.kind === "video")) block("video_alone", `On ${p.name} a video can't be combined with other files.`);
    if (r.gifAlone && v.media.some((m) => m.mime === "image/gif")) block("gif_alone", `On ${p.name} a GIF can't be combined with other files.`);
  }
  return { issues, counts };
}

export const blocked = (issues: Issue[]) => issues.some((i) => i.level === "block");
