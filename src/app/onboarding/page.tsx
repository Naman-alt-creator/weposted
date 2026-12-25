import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/auth";
import { billingOn } from "@/core/plans";
import { callerFromUser } from "@/server/caller";
import { load } from "@/server/page";
import { AiOff } from "@/ui/ai-off";
import { Connect } from "@/ui/accounts";
import { Mark } from "@/ui/icons";
import { Begin, FirstPost, PreferencesStep, WebsiteStep } from "@/ui/setup";
import { Trail } from "@/ui/trail";
import type { Account, Brand, Platforms, Slot, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Set up" };

const STEPS = {
  channels: { n: 2, left: "About 2 minutes left", title: "Connect where you post", text: "Start with one. You can add the rest any time from Channels." },
  website: { n: 3, left: "About 1 minute left", title: "Teach WePosted how you sound", text: "Point it at your website, or describe yourself in a few lines. Everything it writes starts from this." },
  preferences: { n: 4, left: "Under a minute left", title: "A few choices", text: "Change any of them, or continue as is. They're all in Settings later." },
  "first-post": { n: 5, left: "Last step", title: "Write your first post", text: "Nothing goes out until you approve it." },
} as const;

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ step?: string; connect?: string; platform?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/signin");
  const ready = Boolean((await callerFromUser(user.id)).workspaceId);
  const { step } = await searchParams;
  if (ready && !(step && step in STEPS)) redirect("/compose");
  const id = (ready ? step : "channels") as keyof typeof STEPS;
  const { n, left, title, text } = STEPS[id];
  const [accounts, info, brand, workspace] = ready ? await Promise.all([load<Account[]>("accounts.list"), load<Platforms>("platforms.list"), load<Brand>("brand.get"), load<Workspace>("workspace.get")]) : [];
  const first = user.name?.trim().split(/\s+/)[0];
  return (
    <div className="door">
      <header><span className="brand"><Mark />WePosted</span><Trail at={n} /><span className="meta">{left}</span></header>
      <main className={id === "first-post" ? "wide" : undefined}>
        <div><h1>{title}</h1><p>{text}</p></div>
        {!accounts || !info || !brand || !workspace ? <Begin name={first ? `${first}'s workspace` : "My workspace"} next={billingOn() ? "/strategy" : undefined} />
          : id === "channels" ? <><Connect accounts={accounts} {...info} /><div className="foot stay"><span className="meta">Nothing is published until you say so.</span><Link className={`btn${accounts.length ? " primary" : ""}`} href="/onboarding?step=website">{accounts.length ? `Continue with ${accounts.length} ${accounts.length === 1 ? "channel" : "channels"}` : "Skip for now"}</Link></div></>
          : id === "website" ? <WebsiteStep brand={brand} pillars={workspace.pillars} />
          : id === "preferences" ? <PreferencesStep brand={brand} workspace={workspace} slots={(await load<{ slots: Slot[] }>("queue.get")).slots} />
          : <><AiOff className="note" /><FirstPost accounts={accounts} platforms={info.platforms} workspace={workspace} brand={brand} /></>}
      </main>
    </div>
  );
}
