// What someone pastes about themselves: links, plain words, or both. Runs in the browser too, so it can answer while they type.

// These show a sign-in page to anyone else, or ask apps not to read them. Reading one would describe the network instead of the person.
export const WALLED: Record<string, string> = { "linkedin.com": "LinkedIn", "x.com": "X", "twitter.com": "X", "instagram.com": "Instagram", "threads.net": "Threads", "threads.com": "Threads", "facebook.com": "Facebook", "tiktok.com": "TikTok" };
const hostOf = (link: string) => { try { return new URL(/^https?:/i.test(link) ? link : `https://${link}`).hostname.toLowerCase(); } catch { return ""; } };
export const walled = (link: string) => { const host = hostOf(link.trim()); return Object.entries(WALLED).find(([d]) => host === d || host.endsWith(`.${d}`))?.[1]; };

/** True when the whole text is one web address, with or without https. */
export const isLink = (text: string) => !/\s/.test(text) && /^(https?:\/\/\S+|[\w-]+(\.[\w-]+)*\.[a-z]{2,}([/?#]\S*)?)$/i.test(text);

export const MAX_LINKS = 3;
/** Fewer characters than this say too little about someone to plan from. */
const ENOUGH = 20;

// In a sentence, "Node.js" and "done.Next" look like addresses too.
const inSentence = (t: string) => /^(https?:\/\/|www\.)\S+\.\S/i.test(t) || (/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}([/?#]\S*)?$/.test(t) && !/^[\w.-]+\.(js|ts|tsx|jsx|css|html|json|txt|pdf|csv|png|jpe?g|svg|zip)$/i.test(t));

/** The links in a text, and what they wrote around them if it says something by itself. */
export function splitSource(text: string): { links: string[]; words: string } {
  const all = text.trim();
  if (isLink(all)) return { links: [all], words: "" };
  const tokens = all.split(/\s+/).map((t) => t.replace(/^[("'<[]+|[)"'>\].,;:!?]+$/g, "")).filter(Boolean);
  const links = [...new Set(tokens.filter(inSentence))];
  const rest = tokens.filter((t) => !inSentence(t)).join(" ");
  return { links, words: rest.length >= ENOUGH ? all : "" };
}
