import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/auth";
import { callerFromUser } from "@/server/caller";
import { load } from "@/server/page";
import { AiOff } from "@/ui/ai-off";
import { Mark } from "@/ui/icons";
import { AskStep, LinkStep } from "@/ui/setup";
import { Trail } from "@/ui/trail";
import type { Brand, Strategy } from "@/ui/types";

export const metadata: Metadata = { title: "Set up", robots: { index: false } };

const STEPS = {
  goals: { n: 2, title: "What do you want from your marketing?", text: "Pick as many as you like. WePosted plans your posts around them." },
  content: { n: 3, title: "What do you want to post?", text: "Pick the kinds of posts you'd be happy to see under your name." },
  link: { n: 4, title: "What’s your website?", text: "WePosted reads it, writes your strategy and checks your site. Then your agents start drafting." },
} as const;

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/signin");
  const ready = Boolean((await callerFromUser(user.id)).workspaceId);
  const { step } = await searchParams;
  if (ready && !(step && step in STEPS)) redirect("/home");
  const id = (ready ? step : "goals") as keyof typeof STEPS;
  const strategy = id === "link" ? (await load<{ strategy: Strategy | null }>("strategy.get")).strategy : null;
  const brand = ready && (id === "goals" || id === "content") ? await load<Brand>("brand.get") : null;
  const { n, title, text } = STEPS[id];
  const first = user.name?.trim().split(/\s+/)[0];
  return (
    <div className="door setup">
      <header><span className="brand"><Mark />WePosted</span><Trail at={n} /></header>
      <main>
        <div><h1>{title}</h1><p>{text}</p></div>
        {id === "goals" || id === "content" ? <AskStep key={id} about={id} name={ready ? null : first ? `${first}'s brand` : "My brand"} initial={(id === "goals" ? brand?.goals : brand?.contentTypes) ?? []} />
          : <><AiOff className="note" /><LinkStep initial={strategy?.source} /></>}
      </main>
    </div>
  );
}
