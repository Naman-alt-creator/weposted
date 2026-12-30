import type { Metadata } from "next";
import { load } from "@/server/page";
import { AeoPage } from "@/ui/aeo-agent";
import type { Aeo, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "AEO agent" };

export default async function Page() {
  const [aeo, { timezone }] = await Promise.all([load<Aeo>("aeo.get"), load<Workspace>("workspace.get")]);
  return <AeoPage aeo={aeo} timezone={timezone} />;
}
