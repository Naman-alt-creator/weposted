import type { Metadata } from "next";
import { load } from "@/server/page";
import { AeoPage } from "@/ui/aeo-agent";
import { SeoPage } from "@/ui/search-agents";
import type { Aeo, Google, GoogleResult, Seo, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "SEO agent" };

export default async function Page({ searchParams }: { searchParams: Promise<GoogleResult & { part?: string }> }) {
  const [{ part, ...back }, { timezone }] = await Promise.all([searchParams, load<Workspace>("workspace.get")]);
  if (part === "answers") return <AeoPage aeo={await load<Aeo>("aeo.get")} timezone={timezone} />;
  const [google, seo] = await Promise.all([load<Google>("google.get"), load<Seo>("seo.get")]);
  return <SeoPage seo={seo} google={google} back={back} timezone={timezone} />;
}
