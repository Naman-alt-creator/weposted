import { signOut } from "@/auth";
import { load, viewer } from "@/server/page";
import { QueueForm, WorkspaceForm } from "@/ui/preferences";
import type { Platforms, Slot, Workspace } from "@/ui/types";

export default async function PreferencesPage() {
  const [workspace, queue, { platforms }, { user }] = await Promise.all([load<Workspace>("workspace.get"), load<{ slots: Slot[] }>("queue.get"), load<Platforms>("platforms.list"), viewer()]);
  return (
    <>
      <section className="section"><h2>Workspace</h2><WorkspaceForm workspace={workspace} /></section>
      <section className="section"><div><h2>Queue times</h2><p className="muted">When you add a post to the queue, it takes the next free time for its platform.</p></div><QueueForm slots={queue.slots} platforms={platforms.map(({ id, name }) => ({ id, name }))} /></section>
      <section className="section"><h2>You</h2><p className="muted">Signed in as {user.name ?? user.email}.</p><form action={async () => { "use server"; await signOut({ redirectTo: "/signin" }); }}><button className="btn">Sign out</button></form></section>
    </>
  );
}
