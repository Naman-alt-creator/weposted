import type { Metadata } from "next";
import { load } from "@/server/page";
import { isDay } from "@/ui/format";
import { Editor } from "@/ui/editor/editor";
import type { Account, Platforms, Post, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Edit post" };

export default async function EditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ version?: string; on?: string }> }) {
  const [{ id }, { version, on }] = await Promise.all([params, searchParams]);
  const [post, accounts, { platforms }, { timezone }] = await Promise.all([load<Post>("posts.get", { id }), load<Account[]>("accounts.list"), load<Platforms>("platforms.list"), load<Workspace>("workspace.get")]);
  return <Editor key={post.id} post={post} accounts={accounts} platforms={platforms} timezone={timezone} open={version} on={isDay(on) ? on : undefined} />;
}
