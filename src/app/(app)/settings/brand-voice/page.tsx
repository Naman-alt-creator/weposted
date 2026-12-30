import { load } from "@/server/page";
import { BrandForm } from "@/ui/brand-form";
import { Lessons } from "@/ui/lessons";
import type { Brand, Lesson, Platforms, Workspace } from "@/ui/types";

export const metadata = { title: "Brand voice" };

export default async function VoicePage() {
  const [brand, { platforms }, { name }, { lessons }] = await Promise.all([load<Brand>("brand.get"), load<Platforms>("platforms.list"), load<Workspace>("workspace.get"), load<{ lessons: Lesson[] }>("lessons.list")]);
  return <BrandForm brand={brand} platforms={platforms} workspace={name} learned={<Lessons lessons={lessons} />} />;
}
