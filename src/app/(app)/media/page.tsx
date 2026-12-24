import type { Metadata } from "next";
import { load } from "@/server/page";
import { MediaLibrary } from "@/ui/media-library";
import type { Media, MediaSummary, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Media" };

export default async function MediaPage({ searchParams }: { searchParams: Promise<{ kind?: string; folder?: string; search?: string; open?: string }> }) {
  const q = await searchParams;
  const kind = ["image", "video", "document"].includes(q.kind ?? "") ? q.kind : undefined;
  const folder = q.folder?.slice(0, 60) || undefined;
  const search = q.search?.slice(0, 200) || undefined;
  const [files, summary, { timezone }] = await Promise.all([load<Media[]>("media.list", { kind, folder, search, limit: 100 }), load<MediaSummary>("media.summary"), load<Workspace>("workspace.get")]);
  return <MediaLibrary files={files} summary={summary} kind={kind} folder={folder} search={search} openId={q.open} timezone={timezone} />;
}
