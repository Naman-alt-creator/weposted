"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CONTENT_TYPES, GOALS } from "@/core/aims";
import { api } from "./api";
import { useAction } from "./feedback";
import { Picks } from "./picks";
import { SourceForm } from "./source-form";

const go = (step: string) => `/onboarding?step=${step}`;

const ASKS = {
  goals: { field: "goals", options: GOALS, label: "What do you want from your marketing?", own: "sell out my next workshop", next: "content" },
  content: { field: "contentTypes", options: CONTENT_TYPES, label: "What do you want to post?", own: "book reviews", next: "link" },
} as const;

/** One question with answers to tap. The workspace is made with sensible settings on the first one, so nobody starts with a form. */
export function AskStep({ about, name, initial }: { about: keyof typeof ASKS; /** Set while the workspace is still to be made. */ name: string | null; initial: string[] }) {
  const a = ASKS[about];
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const missing = useRef(name !== null);
  const { busy, run } = useAction();
  const make = async () => {
    if (!missing.current) return;
    await api("POST", "/workspace", { name, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" })
      .catch(() => api("POST", "/workspace", { name, timezone: "UTC" })); // the browser's name for its timezone may be unknown to the server
    missing.current = false;
    window.history.replaceState(null, "", go(about)); // a reload comes back to this question
  };
  const leave = (save: boolean) => run(save ? "save" : "skip", async () => {
    await make();
    if (save) await api("PATCH", "/brand", { [a.field]: value.map((v) => v.trim()).filter(Boolean) });
    router.push(go(a.next));
  });
  return (
    <form className="section" style={{ gap: 32 }} onSubmit={(e) => { e.preventDefault(); leave(true); }}>
      <Picks id={about} label={a.label} options={a.options} own={a.own} value={value} onChange={setValue} />
      <div className="actions"><button type="button" className="btn ghost" disabled={!!busy} onClick={() => leave(false)}>Skip</button><button className="btn primary" disabled={!!busy || !value.some((v) => v.trim())}>{busy === "save" ? "Saving…" : "Continue"}</button></div>
    </form>
  );
}

/** Their website. Everything else is worked out from it. */
export const LinkStep = ({ initial }: { initial?: string }) => <SourceForm initial={initial}><Link className="btn ghost" href="/home">Skip for now</Link></SourceForm>;
