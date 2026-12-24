import type { Metadata } from "next";
import { load } from "@/server/page";
import { Accounts, ChooseDestinations } from "@/ui/accounts";
import type { Account, Platforms } from "@/ui/types";

export const metadata: Metadata = { title: "Channels" };

export default async function ChannelsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [accounts, platforms, q] = await Promise.all([load<Account[]>("accounts.list"), load<Platforms>("platforms.list"), searchParams]);
  const name = platforms.platforms.find((p) => p.id === q.platform)?.name;
  // `message` arrives in the address, so it is shown as plain text next to our own words and never alone.
  const result = !name ? null : q.connect === "done" ? `${name} is connected.` : q.connect === "cancelled" ? `${name} wasn't connected because the sign-in was cancelled.` : q.connect === "failed" ? `${name} wasn't connected. ${(q.message ?? "").slice(0, 300)}` : null;
  const picks = name && q.connect === "choose" && q.choose ? await load<{ destinations: { id: string; handle: string; name: string }[] }>("accounts.destinations", { state: q.choose }) : null;
  return (
    <Accounts accounts={accounts} {...platforms} returning={q.connect === "done" || q.connect === "cancelled"}>
      {result && <div role="status" className={`banner${q.connect === "done" ? "" : " failed"}`}>{result}</div>}
      {picks && <ChooseDestinations state={q.choose!} platformName={name!} destinations={picks.destinations} />}
    </Accounts>
  );
}
