import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasPlatform, platform } from "@/platforms";
import { load } from "@/server/page";
import { AgentPage } from "@/ui/agent";
import { Threads } from "@/ui/threads";
import type { Agent, Reddit, Workspace } from "@/ui/types";

type Props = { params: Promise<{ platform: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { platform: id } = await params;
  return { title: hasPlatform(id) ? `${platform(id).name} agent` : "Not found" };
}

export default async function Page({ params }: Props) {
  const { platform: id } = await params;
  if (!hasPlatform(id)) notFound();
  const [agent, { timezone }] = await Promise.all([load<Agent>("agents.get", { platform: id }), load<Workspace>("workspace.get")]);
  return <AgentPage key={id} agent={agent} timezone={timezone}>{agent.threads && <Threads reddit={await load<Reddit>("reddit.get")} timezone={timezone} />}</AgentPage>;
}
