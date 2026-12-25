const segments = (t: string) => [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(t)].map((s) => s.segment);
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
export const URLS = /https?:\/\/[^\s<>"')\]]+/gi;

/** For chats, which show a message on one line. */
export const oneLine = (t: string) => t.replace(/\s+/g, " ").trim();

export const countChars = (t: string) => [...t].length;

export const countGraphemes = (t: string) => segments(t).length;

/** Mastodon counts every link as 23, and leaves the server out of @name@server. */
export const countMastodon = (t: string) => countGraphemes(t.replace(URLS, "x".repeat(23)).replace(/(?<![\p{L}\p{N}_.@/])(@[\p{L}\p{N}_.-]+)@[\p{L}\p{N}.-]+/gu, "$1"));

/** Threads counts an emoji as its number of UTF-8 bytes. */
export const countThreads = (t: string) => segments(t).reduce((n, g) => n + (EMOJI.test(g) ? Buffer.byteLength(g) : [...g].length), 0);

/** X counts every link as 23, emoji as 2, and characters outside its Latin-like ranges as 2. */
export function countX(t: string): number {
  let n = 0;
  const rest = t.normalize("NFC").replace(URLS, () => ((n += 23), ""));
  for (const g of segments(rest)) {
    if (EMOJI.test(g)) { n += 2; continue; }
    for (const ch of g) {
      const c = ch.codePointAt(0)!;
      n += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2;
    }
  }
  return n;
}

export const hashtags = (t: string) => t.replace(URLS, "").match(/(?<![\p{L}\p{N}_&/])#[\p{L}\p{N}_]*[\p{L}_][\p{L}\p{N}_]*/gu) ?? [];
export const mentions = (t: string) => t.match(/(?<![\p{L}\p{N}_.])@[\p{L}\p{N}_.]+/gu) ?? [];
export const links = (t: string) => [...new Set(t.match(URLS) ?? [])];
