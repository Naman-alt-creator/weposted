import { load } from "@/server/page";
import { Pillars } from "@/ui/lists";
import type { Workspace } from "@/ui/types";

export const metadata = { title: "Content pillars" };

export default async function PillarsPage() {
  const { pillars } = await load<Workspace>("workspace.get");
  return <><div><h2 className="big">Content pillars</h2><p className="muted">The few topics you keep coming back to. Tag posts and templates with one to keep a balance.</p></div><Pillars pillars={pillars} /></>;
}
