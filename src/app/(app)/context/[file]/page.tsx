import type { Metadata } from "next";
import { load } from "@/server/page";
import { FilePage } from "@/ui/context";
import type { ContextFile } from "@/ui/types";

type Props = { params: Promise<{ file: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> { return { title: (await params).file }; }

export default async function Page({ params }: Props) {
  return <FilePage file={await load<ContextFile>("files.get", { name: (await params).file })} />;
}
