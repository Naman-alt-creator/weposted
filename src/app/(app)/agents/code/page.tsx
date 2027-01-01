import type { Metadata } from "next";
import { load } from "@/server/page";
import { CodePage } from "@/ui/code-agent";
import type { Code, GithubResult, Releases, Workspace } from "@/ui/types";

export const metadata: Metadata = { title: "Coding agent" };

export default async function Page({ searchParams }: { searchParams: Promise<GithubResult> }) {
  const [back, code, releases, { timezone }] = await Promise.all([searchParams, load<Code>("code.get"), load<Releases>("releases.get"), load<Workspace>("workspace.get")]);
  return <CodePage code={code} releases={releases} back={back} timezone={timezone} />;
}
