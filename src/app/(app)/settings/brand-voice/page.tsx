import { load } from "@/server/page";
import { BrandForm } from "@/ui/brand-form";
import type { Brand, Platforms, Workspace } from "@/ui/types";

export default async function VoicePage() {
  const [brand, { platforms }, { name }] = await Promise.all([load<Brand>("brand.get"), load<Platforms>("platforms.list"), load<Workspace>("workspace.get")]);
  return <BrandForm brand={brand} platforms={platforms} workspace={name} />;
}
