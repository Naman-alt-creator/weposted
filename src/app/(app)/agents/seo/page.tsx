import type { Metadata } from "next";
import { load } from "@/server/page";
import { SeoPage } from "@/ui/search-agents";
import type { Google, GoogleResult, Seo, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "SEO agent" };

export default async function Page({ searchParams }: { searchParams: Promise<GoogleResult> }) {
  const [back, google, seo, { timezone }] = await Promise.all([searchParams, load<Google>("google.get"), load<Seo>("seo.get"), load<Workspace>("workspace.get")]);
  return <SeoPage seo={seo} google={google} back={back} timezone={timezone} />;
}
