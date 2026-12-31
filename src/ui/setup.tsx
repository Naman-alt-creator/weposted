"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CONTENT_TYPES, GOALS } from "@/core/aims";
import { api } from "./api";
import { useAction } from "./feedback";
import { Picks } from "./picks";
import { SourceForm } from "./source-form";

export type SetupStep = "site" | "goals" | "posts";
const go = (step: SetupStep) => `/onboarding?step=${step}`;

/** The website comes first: it is checked while two questions are answered. The brand is made here, with sensible settings. */
export function SiteStep({ name, initial }: { /** Set while the brand is still to be made. */ name: string | null; initial?: string }) {
  const missing = useRef(name !== null);
  const router = useRouter();
  const { busy, run } = useAction();
  const make = async () => {
    if (!missing.current) return;
    await api("POST", "/workspace", { name, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" })
      .catch(() => api("POST", "/workspace", { name, timezone: "UTC" })); // the browser's name for its timezone may be unknown to the server
    missing.current = false;
    window.history.replaceState(null, "", go("site")); // a reload comes back to this question
  };
  return <SourceForm initial={initial} button="Continue" setup={{ make, next: go("goals") }}><button type="button" className="btn ghost" disabled={!!busy} onClick={() => run("skip", async () => { await make(); router.push(go("goals")); })}>I don&apos;t have one yet</button></SourceForm>;
}

const ASKS = {
  goals: { field: "goals", options: GOALS, own: "sell out my next workshop", back: "site", next: go("posts") },
  posts: { field: "contentTypes", options: CONTENT_TYPES, own: "book reviews", back: "goals", next: "/home" },
} as const;

/** One question with answers to pick, or to leave alone. The strategy is written after the last one. */
export function PickStep({ step, title, initial, asking }: { step: keyof typeof ASKS; title: string; initial: string[]; /** The strategy waits for these answers. */ asking: boolean }) {
  const { field, options, own, back, next } = ASKS[step];
  const [value, set] = useState(initial);
  const router = useRouter();
  const { busy, run } = useAction();
  const save = async () => {
    await api("PATCH", "/brand", { [field]: value.map((x) => x.trim()).filter(Boolean) });
    if (next === "/home" && asking) await api("POST", "/analysis", {});
    router.push(next);
    await new Promise(() => {}); // the button stays pressed until the next page is there
  };
  return (
    <form className="asks" onSubmit={(e) => { e.preventDefault(); run("save", save); }}>
      <Picks small id={`own-${step}`} label={title} options={options} own={own} value={value} onChange={set} />
      <div className="actions"><Link className="btn ghost" href={go(back)}>Back</Link><button className="btn primary" disabled={!!busy}>{busy ? "Saving…" : value.length ? "Continue" : "Skip"}</button></div>
    </form>
  );
}
