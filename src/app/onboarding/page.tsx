import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser, signOut } from "@/auth";
import { callerFromUser } from "@/server/caller";
import { load } from "@/server/page";
import { AiOff } from "@/ui/ai-off";
import { Mark } from "@/ui/icons";
import { PickStep, SiteStep, type SetupStep } from "@/ui/setup";
import type { Analysis, Brand } from "@/ui/types";

const STEPS: Record<SetupStep, { name: string; title: string }> = {
  site: { name: "Website", title: "What’s your website?" },
  goals: { name: "Goals", title: "What should your marketing do?" },
  posts: { name: "Posts", title: "What would you like to post?" },
};
const ORDER = Object.keys(STEPS) as SetupStep[];

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ step?: string }> }): Promise<Metadata> {
  const { step } = await searchParams;
  return { title: `Set up: ${STEPS[step && step in STEPS ? (step as SetupStep) : "site"].name}`, robots: { index: false } };
}

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/signin");
  const ready = Boolean((await callerFromUser(user.id)).workspaceId);
  const { step } = await searchParams;
  if (ready && !(step && step in STEPS)) redirect("/home");
  const id = (ready ? step : "site") as SetupStep;
  const [brand, { analysis }] = ready ? await Promise.all([load<Brand>("brand.get"), load<{ analysis: Analysis | null }>("analysis.get")]) : [null, { analysis: null }];
  const first = user.name?.trim().split(/\s+/)[0];
  const { title } = STEPS[id];
  return (
    <div className="door setup">
      <header><span className="brand"><Mark />WePosted</span>
        <form action={async () => { "use server"; await signOut({ redirectTo: "/signin" }); }}><button className="link quiet" title={user.email}>Sign out</button></form></header>
      <main key={id} className="arrive">
        <h1>{title}</h1>
        {id === "site" && <AiOff className="note" />}
        {id === "site" ? <SiteStep name={ready ? null : first ? `${first}'s brand` : "My brand"} initial={analysis?.link} />
          : <PickStep step={id} title={title} initial={id === "goals" ? brand!.goals : brand!.contentTypes} asking={!!analysis?.steps.some((s) => s.state === "asking")} />}
      </main>
      <footer className="dots"><span className="sr">Step {ORDER.indexOf(id) + 1} of {ORDER.length}</span>{ORDER.map((s) => <i key={s} aria-hidden className={s === id ? "on" : undefined} />)}</footer>
    </div>
  );
}
