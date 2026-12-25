import { load, viewer } from "@/server/page";
import { DeleteBrand, QueueForm, WorkspaceForm } from "@/ui/preferences";
import type { Platforms, Slot, Workspace } from "@/ui/types";

export default async function WorkspacePage() {
  const [workspace, queue, { platforms }, { user }] = await Promise.all([load<Workspace>("workspace.get"), load<{ slots: Slot[] }>("queue.get"), load<Platforms>("platforms.list"), viewer()]);
  return (
    <>
      <h2 className="big">Workspace</h2>
      <WorkspaceForm workspace={workspace} />
      <section className="section"><div><h2>Queue times</h2><p className="muted">When you add a post to the queue, it takes the next free time for its channel.</p></div><QueueForm slots={queue.slots} platforms={platforms.map(({ id, name, connected }) => ({ id, name, connected }))} /></section>
      <DeleteBrand name={workspace.name} />
      <p className="meta">Signed in as {user.name ?? user.email}. Sign out from your name in the sidebar.</p>
    </>
  );
}
