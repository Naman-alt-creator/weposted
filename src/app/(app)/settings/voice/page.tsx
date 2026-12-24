import { load } from "@/server/page";
import { BrandForm } from "@/ui/brand-form";
import type { Brand } from "@/ui/types";

export default async function VoicePage() {
  return <BrandForm brand={await load<Brand>("brand.get")} />;
}
