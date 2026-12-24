import { load } from "@/server/page";
import { Signatures } from "@/ui/lists";
import type { Workspace } from "@/ui/types";

export default async function SignaturesPage() {
  const { signatures } = await load<Workspace>("workspace.get");
  return <><div><h2 className="big">Signatures</h2><p className="muted">Closing lines you can add to a post from Compose.</p></div><Signatures signatures={signatures} /></>;
}
