import type { Metadata } from "next";
import { load } from "@/server/page";
import { CodePage } from "@/ui/code-agent";
import type { Code, GithubResult, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Coding agent" };

export default async function Page({ searchParams }: { searchParams: Promise<GithubResult> }) {
  const [back, code, { timezone }] = await Promise.all([searchParams, load<Code>("code.get"), load<Workspace>("workspace.get")]);
  return <CodePage code={code} back={back} timezone={timezone} />;
}
