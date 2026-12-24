import type { Metadata } from "next";
import { load } from "@/server/page";
import { AiOff } from "@/ui/ai-off";
import { Editor } from "@/ui/editor/editor";
import { isDay } from "@/ui/format";
import type { Account, Brand, Media, Platforms, PostingSet, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "New post" };

export default async function ComposePage({ searchParams }: { searchParams: Promise<{ on?: string; set?: string; media?: string }> }) {
  const q = await searchParams;
  const [accounts, { platforms }, workspace, brand, sets, media] = await Promise.all([
    load<Account[]>("accounts.list"), load<Platforms>("platforms.list"), load<Workspace>("workspace.get"), load<Brand>("brand.get"), q.set ? load<PostingSet[]>("sets.list") : [], q.media ? load<Media>("media.get", { id: q.media }) : null,
  ]);
  return <><AiOff /><Editor key={`${q.set}${q.media}`} post={null} accounts={accounts} platforms={platforms} workspace={workspace} tones={brand.tones} on={isDay(q.on) ? q.on : undefined} set={sets.find((s) => s.id === q.set)} media={media ? [media] : []} /></>;
}
