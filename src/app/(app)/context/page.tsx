import type { Metadata } from "next";
import { load } from "@/server/page";
import { ContextPage } from "@/ui/context";
import type { AgentRow, Brand, FileRow, Strategy, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Context" };

export default async function Page() {
  const [workspace, brand, { strategy }, { files }, { agents }] = await Promise.all([load<Workspace>("workspace.get"), load<Brand>("brand.get"), load<{ strategy: Strategy | null }>("strategy.get"), load<{ files: FileRow[] }>("files.list"), load<{ agents: AgentRow[] }>("agents.list")]);
  return <ContextPage workspace={workspace} brand={brand} strategy={strategy} files={files} channels={agents.length} />;
}
