import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/auth";
import { billingOn } from "@/core/plans";
import { callerFromUser } from "@/server/caller";
import { load } from "@/server/page";
import { Connect } from "@/ui/accounts";
import { AiOff } from "@/ui/ai-off";
import { Mark } from "@/ui/icons";
import { AskStep, CheckStep, LinkStep, StartWeek } from "@/ui/setup";
import { Trail } from "@/ui/trail";
import type { Account, Brand, Platforms, Strategy } from "@/ui/types";

export const metadata: Metadata = { title: "Set up", robots: { index: false } };

const STEPS = {
  goals: { n: 2, title: "What do you want from posting?", text: "Pick as many as you like. WePosted plans your posts around them." },
  content: { n: 3, title: "What do you want to post?", text: "Pick the kinds of posts you'd be happy to see under your name." },
  link: { n: 4, title: "Paste a link that says who you are", text: "Your website, a profile, a GitHub page, a blog. WePosted reads it and works out who you're for, how you sound and what to post about." },
  check: { n: 5, title: "Here's what it understood", text: "Every post starts from this, so fix what's off." },
  channels: { n: 6, title: "Connect where you post", text: "Each channel gets its own agent. Start with one and add the rest any time." },
} as const;

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/signin");
  const ready = Boolean((await callerFromUser(user.id)).workspaceId);
  const { step } = await searchParams;
  if (ready && !(step && step in STEPS)) redirect("/home");
  const id = (ready ? step : "goals") as keyof typeof STEPS;
  const strategy = ready ? (await load<{ strategy: Strategy | null }>("strategy.get")).strategy : null;
  if (id === "check" && !strategy) redirect("/onboarding?step=link");
  const brand = ready && (id === "goals" || id === "content") ? await load<Brand>("brand.get") : null;
  const { n, title, text } = STEPS[id];
  const first = user.name?.trim().split(/\s+/)[0];
  return (
    <div className="door setup">
      <header><span className="brand"><Mark />WePosted</span><Trail at={n} /></header>
      <main className={id === "channels" ? "wide" : undefined}>
        <div><h1>{title}</h1><p>{text}</p></div>
        {id === "goals" || id === "content" ? <AskStep key={id} about={id} name={ready ? null : first ? `${first}'s workspace` : "My workspace"} initial={(id === "goals" ? brand?.goals : brand?.contentTypes) ?? []} />
          : id === "link" ? <><AiOff className="note" /><LinkStep initial={strategy?.source} /></>
          : id === "check" ? <CheckStep key={String(strategy!.createdAt)} strategy={strategy!} next={billingOn() ? "/settings/plan" : "/onboarding?step=channels"} />
          : <Channels approved={!!strategy?.approvedAt} />}
      </main>
    </div>
  );
}

async function Channels({ approved }: { approved: boolean }) {
  const [accounts, info] = await Promise.all([load<Account[]>("accounts.list"), load<Platforms>("platforms.list")]);
  return (
    <><Connect accounts={accounts} {...info} />
      <div className="foot stay"><span className="meta">Nothing is published until you say yes.</span>
        <div className="actions">{accounts.length > 0 && approved ? <><Link className="btn ghost" href="/home">Later</Link><StartWeek channels={new Set(accounts.map((a) => a.platform)).size} /></> : <Link className={`btn${accounts.length ? " primary" : ""}`} href="/home">{accounts.length ? "Continue" : "Skip for now"}</Link>}</div></div></>
  );
}
