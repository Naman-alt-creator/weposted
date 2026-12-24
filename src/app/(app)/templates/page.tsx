import type { Metadata } from "next";
import { load } from "@/server/page";
import { Templates } from "@/ui/templates";
import type { Platforms, PostingSet, Template, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Templates" };

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<{ pillar?: string }> }) {
  const [{ pillar }, sets, templates, { platforms }, workspace] = await Promise.all([searchParams, load<PostingSet[]>("sets.list"), load<Template[]>("templates.list"), load<Platforms>("platforms.list"), load<Workspace>("workspace.get")]);
  return <Templates sets={sets} templates={templates} platforms={platforms} workspace={workspace} pillar={pillar?.slice(0, 60) || undefined} />;
}
