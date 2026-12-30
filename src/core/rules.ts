// The person's rules for one channel: one per line, with notes on how long each applies and what it takes the place of.

/** What is known about one rule besides its words. */
export type RuleNote = { text: string; added: string; /** The last day it applies, as YYYY-MM-DD. */ until?: string; /** The instruction for every channel that it takes the place of. */ instead?: string };
type Rules = { channelRules: Record<string, string>; ruleNotes?: Record<string, RuleNote[]> };

export const linesOf = (text = "") => text.split("\n").map((l) => l.trim()).filter(Boolean);
export const sameRule = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const noteOn = (notes: RuleNote[] | undefined, line: string) => notes?.find((n) => sameRule(n.text, line));
export const isOver = (note: RuleNote | undefined, today: string) => Boolean(note?.until && note.until < today);

/** Every channel's rules without the ones whose last day has passed. */
export const inForce = (b: Rules, today: string) => Object.fromEntries(Object.entries(b.channelRules)
  .map(([id, text]) => [id, linesOf(text).filter((l) => !isOver(noteOn(b.ruleNotes?.[id], l), today)).join("\n")] as const).filter(([, text]) => text));

/** One channel's rules as its agent reads them. A rule that replaces an instruction for every channel says which one. */
export const spelledOut = (b: Rules, platformId: string) => linesOf(b.channelRules[platformId])
  .map((l) => { const instead = noteOn(b.ruleNotes?.[platformId], l)?.instead; return instead ? `${l} (on this channel, instead of "${instead}")` : l; }).join("\n");

/** Notes for rules that were written out whole: kept for lines that are still there and still apply. */
export const keepNotes = (b: Rules, next: Record<string, string>, today: string) => Object.fromEntries(Object.entries(next)
  .map(([id, text]) => [id, linesOf(text).flatMap((l) => { const n = noteOn(b.ruleNotes?.[id], l); return n && !isOver(n, today) ? [n] : []; })] as const).filter(([, notes]) => notes.length));
