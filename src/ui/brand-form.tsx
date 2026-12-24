"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";
import { useAction, useToast } from "./feedback";
import { Icon } from "./icons";
import type { Brand } from "./types";

/** `next` is where to go after saving, during setup. */
export function BrandForm({ brand, next }: { brand: Brand; next?: string }) {
  const [v, setV] = useState({ website: brand.website ?? "", about: brand.about, audience: brand.audience, tone: brand.tone, callToAction: brand.callToAction, avoid: brand.bannedWords.join(", "), samples: brand.samples.length ? brand.samples : [""] });
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const set = (change: Partial<typeof v>) => setV((x) => ({ ...x, ...change }));

  const learn = () => run("learn", async () => {
    const r = await api<{ website: string; about: string; audience: string; tone: string }>("POST", "/brand/learn", { website: v.website });
    const found = Object.fromEntries((["about", "audience", "tone"] as const).filter((k) => r[k]).map((k) => [k, r[k]]));
    set({ website: r.website, ...found });
    toast(Object.keys(found).length ? "Filled in from your website. Check it, then save." : "That page didn't say enough. Describe your voice below.");
  });
  const save = () => run("save", async () => {
    await api("PATCH", "/brand", {
      website: v.website.trim() || null, about: v.about, audience: v.audience, tone: v.tone, callToAction: v.callToAction,
      bannedWords: [...new Set(v.avoid.split(",").map((w) => w.trim()).filter(Boolean))], samples: v.samples.map((s) => s.trim()).filter(Boolean),
    });
    if (next) router.push(next);
    else toast("Saved. New writing uses this voice.");
    router.refresh();
  });

  const area = (key: "about" | "audience" | "tone", label: string, placeholder: string, max: number) => (
    <div className="field"><label htmlFor={key}>{label}</label><textarea id={key} maxLength={max} placeholder={placeholder} value={v[key]} onChange={(e) => set({ [key]: e.target.value })} /></div>
  );
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="field">
        <label htmlFor="website">Your website</label>
        <div className="inline"><input id="website" value={v.website} maxLength={500} placeholder="yoursite.com" onChange={(e) => set({ website: e.target.value })} /><button type="button" className="btn" disabled={!!busy || v.website.trim().length < 3} onClick={learn}>{busy === "learn" ? "Reading…" : "Fill in from it"}</button></div>
        <span className="help">Optional. WePosted reads that one page and suggests answers for the next three questions.</span>
      </div>
      {area("about", "Who you are and what you do", "I run a two-person bakery and write about small business", 2000)}
      {area("audience", "Who you write for", "Other shop owners, mostly in their first few years", 1000)}
      {area("tone", "How you sound", "Plain and warm. Short sentences. No hype.", 1000)}
      <div className="field"><label htmlFor="cta">What you usually ask readers to do</label><input id="cta" maxLength={300} value={v.callToAction} placeholder="Reply with their own experience" onChange={(e) => set({ callToAction: e.target.value })} /></div>
      <div className="field"><label htmlFor="avoid">Words to avoid</label><input id="avoid" value={v.avoid} placeholder="synergy, game-changer" onChange={(e) => set({ avoid: e.target.value })} /><span className="help">Separate them with commas. WePosted warns you if one appears.</span></div>
      <div className="field"><span className="label">Posts that sound like you</span><span className="help">Paste two or three you&apos;re happy with. This helps more than any description.</span>
        {v.samples.map((s, i) => (
          <div className="inline" key={i}>
            <textarea aria-label={`Example post ${i + 1}`} maxLength={5000} value={s} onChange={(e) => set({ samples: v.samples.map((x, n) => (n === i ? e.target.value : x)) })} />
            {v.samples.length > 1 && <button type="button" className="btn ghost icon" aria-label={`Remove example ${i + 1}`} onClick={() => set({ samples: v.samples.filter((_, n) => n !== i) })}><Icon name="close" size={16} /></button>}
          </div>
        ))}
        {v.samples.length < 10 && <div><button type="button" className="btn small" onClick={() => set({ samples: [...v.samples, ""] })}>Add another</button></div>}
      </div>
      <div className="actions"><button className="btn primary" disabled={!!busy}>{busy === "save" ? "Saving…" : next ? "Save and finish" : "Save voice"}</button>{next && <button type="button" className="btn ghost" onClick={() => router.push(next)}>Skip for now</button>}</div>
    </form>
  );
}
