import { describe, expect, it } from "vitest";
import { PLATFORMS } from "@/platforms";
import { LOOKS, lookFor, type Look } from "@/ui/editor/looks";

const channel = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const light = (hex: string) => { const n = hex.length === 4 ? [...hex.slice(1)].map((x) => x + x).join("") : hex.slice(1); const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(n.slice(i, i + 2), 16) / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const colour = (c: Look["bg"], theme: 0 | 1) => (typeof c === "string" ? c : c[theme]);

describe("each network's composer", () => {
  it("exists for every channel", () => {
    expect(PLATFORMS.filter((p) => !LOOKS[p.id]).map((p) => p.name)).toEqual([]);
    // And none is left behind for a channel or format that's gone.
    expect(Object.keys(LOOKS).filter((key) => { const [id, format] = key.split(":"); const p = PLATFORMS.find((x) => x.id === id); return !p || (format && !p.formats.some((f) => f.id === format)); })).toEqual([]);
  });
  it("falls back to a plain post box for a channel without one", () => expect(lookFor("somewhere-new")).toMatchObject({ go_: "Post", say: "Write your post" }));
  it("only shows answers from settings the channel has", () => {
    const wrong = PLATFORMS.flatMap((p) => p.formats.flatMap((f) => (lookFor(p.id, f.id).rows ?? []).filter((r) => r.key && !(r.key in (p.settings?.shape ?? {}))).map((r) => `${p.id}: ${r.key}`)));
    expect(wrong).toEqual([]);
  });
  it.each(Object.entries(LOOKS))("%s can be read in light and dark", (_, l) => {
    for (const theme of [0, 1] as const) {
      const bg = colour(l.bg, theme), at = (c: Look["bg"], on = bg) => contrast(colour(c, theme), on);
      expect(at(l.ink)).toBeGreaterThanOrEqual(4.5);
      expect(at(l.sub)).toBeGreaterThanOrEqual(4.5);
      expect(at(l.ink, colour(l.soft, theme))).toBeGreaterThanOrEqual(4.5);
      expect(at(l.link ?? l.ink)).toBeGreaterThanOrEqual(4.5);
      if (l.go_) expect(contrast(colour(l.on, theme), colour(l.go, theme))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
