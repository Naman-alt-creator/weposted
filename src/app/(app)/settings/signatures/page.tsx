import { load } from "@/server/page";
import { Signatures } from "@/ui/lists";
import type { Workspace } from "@/ui/types";

export const metadata = { title: "Signatures" };

export default async function SignaturesPage() {
  const { signatures } = await load<Workspace>("workspace.get");
  return <><div><h2 className="big">Signatures</h2><p className="muted">Closing lines you add to a post with one click.</p></div><Signatures signatures={signatures} /></>;
}
