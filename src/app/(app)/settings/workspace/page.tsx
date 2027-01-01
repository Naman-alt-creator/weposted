import { load, viewer } from "@/server/page";
import { DeleteBrand, QueueForm, WorkspaceForm } from "@/ui/preferences";
import type { Platforms, Slot, Workspace } from "@/ui/types";

export const metadata = { title: "Brand and times" };

export default async function WorkspacePage() {
  const [workspace, queue, { platforms }, _] = await Promise.all([load<Workspace>("workspace.get"), load<{ slots: Slot[] }>("queue.get"), load<Platforms>("platforms.list"), viewer()]);
  return (
    <>
      <h2 className="big">Brand and times</h2>
      <WorkspaceForm workspace={workspace} />
      <section className="section"><div><h2>Posting times</h2><p className="muted">A post you approve without picking a time takes the next free one for its channel.</p></div><QueueForm slots={queue.slots} platforms={platforms.map(({ id, name, connected }) => ({ id, name, connected }))} /></section>
      <DeleteBrand name={workspace.name} />
    </>
  );
}
