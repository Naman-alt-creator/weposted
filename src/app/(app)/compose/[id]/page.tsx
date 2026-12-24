import type { Metadata } from "next";
import { load } from "@/server/page";
import { AiOff } from "@/ui/ai-off";
import { Editor } from "@/ui/editor/editor";
import { isDay } from "@/ui/format";
import type { Account, Brand, Platforms, Post, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Compose" };

export default async function EditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ version?: string; on?: string }> }) {
  const [{ id }, { version, on }] = await Promise.all([params, searchParams]);
  const [post, accounts, { platforms }, workspace, brand] = await Promise.all([load<Post>("posts.get", { id }), load<Account[]>("accounts.list"), load<Platforms>("platforms.list"), load<Workspace>("workspace.get"), load<Brand>("brand.get")]);
  return <><AiOff /><Editor key={post.id} post={post} accounts={accounts} platforms={platforms} workspace={workspace} tones={brand.tones} open={version} on={isDay(on) ? on : undefined} /></>;
}
