import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/auth";
import { callerFromUser } from "@/server/caller";
import { load } from "@/server/page";
import { Accounts } from "@/ui/accounts";
import { BrandForm } from "@/ui/brand-form";
import { Mark } from "@/ui/icons";
import { WorkspaceForm } from "@/ui/preferences";
import type { Account, Brand, Platforms } from "@/ui/types";

export const metadata: Metadata = { title: "Set up" };

const STEPS = {
  workspace: { n: 1, title: "Name your workspace", text: "It holds your accounts, drafts and calendar." },
  accounts: { n: 2, title: "Connect where you post", text: "Start with one. You can add the rest from Settings, and nothing is published until you say so." },
  voice: { n: 3, title: "Teach WePosted your voice", text: "A few lines are enough. Everything it writes for you starts from this." },
};

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/signin");
  const ready = Boolean((await callerFromUser(user.id)).workspaceId);
  const { step } = await searchParams;
  if (ready && step !== "accounts" && step !== "voice") redirect("/");
  const id = ready ? (step as "accounts" | "voice") : "workspace";
  const { n, title, text } = STEPS[id];
  return (
    <div className="door">
      <header className="top"><span className="wordmark"><Mark /> WePosted</span><span className="right meta" style={{ gridColumn: "-2 / -1" }}>Step {n} of 3</span></header>
      <main>
        <div className="narrow">
          <div><h1>{title}</h1><p className="muted" style={{ marginTop: 8 }}>{text}</p></div>
          {id === "workspace" && <WorkspaceForm next="/onboarding?step=accounts" />}
          {id === "accounts" && <>
            <Accounts accounts={await load<Account[]>("accounts.list")} {...await load<Platforms>("platforms.list")} />
            <div className="actions"><Link className="btn primary" href="/onboarding?step=voice">Continue</Link></div>
          </>}
          {id === "voice" && <BrandForm brand={await load<Brand>("brand.get")} next="/" />}
        </div>
      </main>
    </div>
  );
}
