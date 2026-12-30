import type { Metadata } from "next";
import { aiMode, canDraw } from "@/ai/ask";
import type { ArticleTopic } from "@/db/schema";
import { load } from "@/server/page";
import type { ArticleRow, Every, Workspace } from "@/ui/types";
import { WriterPage } from "@/ui/writer-agent";

export const metadata: Metadata = { title: "Writer agent" };

export default async function Page({ searchParams }: { searchParams: Promise<{ for?: string | string[]; page?: string | string[] }> }) {
  const [{ for: about, page }, { articles, topics, every }, { timezone }] = await Promise.all([searchParams, load<{ articles: ArticleRow[]; topics: ArticleTopic[]; every: Every }>("articles.list"), load<Workspace>("workspace.get")]);
  const start = typeof about === "string" ? about.slice(0, 200) : "";
  const old = typeof page === "string" ? page.slice(0, 500) : null;
  return <WriterPage key={`${start} ${old}`} old={old} articles={articles} topics={topics} start={start} every={every} timezone={timezone} on={aiMode() !== "demo"} draws={canDraw()} />;
}
