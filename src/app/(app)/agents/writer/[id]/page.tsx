import type { Metadata } from "next";
import { load } from "@/server/page";
import type { ArticleFull, Seo, Workspace } from "@/ui/types";
import { ArticlePage } from "@/ui/writer-agent";

export const metadata: Metadata = { title: "Article" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [article, seo, { timezone }] = await Promise.all([load<ArticleFull>("articles.get", { id }), load<Seo>("seo.get"), load<Workspace>("workspace.get")]);
  return <ArticlePage key={id} article={article} site={seo.link} timezone={timezone} />;
}
