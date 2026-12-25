import type { Metadata } from "next";
import { load } from "@/server/page";
import { StrategyPage } from "@/ui/strategy";
import type { Brand, Strategy } from "@/ui/types";

export const metadata: Metadata = { title: "Strategy" };

export default async function Page() {
  const [{ strategy }, brand] = await Promise.all([load<{ strategy: Strategy | null }>("strategy.get"), load<Brand>("brand.get")]);
  return <StrategyPage strategy={strategy} website={brand.website ?? ""} />;
}
