import type { Metadata } from "next";
import { load } from "@/server/page";
import { GeoPage } from "@/ui/search-agents";
import type { Geo, Google, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "GEO agent" };

export default async function Page() {
  const [google, geo, { timezone }] = await Promise.all([load<Google>("google.get"), load<Geo>("geo.get"), load<Workspace>("workspace.get")]);
  return <GeoPage geo={geo} google={google} timezone={timezone} />;
}
