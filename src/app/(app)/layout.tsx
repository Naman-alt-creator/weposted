import { signOut } from "@/auth";
import { load, viewer } from "@/server/page";
import { Sidebar } from "@/ui/nav";
import type { Account, Counts, Notice, Platforms, Workspace } from "@/ui/types";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = await viewer();
  const [workspace, { unread, notifications }, counts, accounts, { platforms }] = await Promise.all([
    load<Workspace>("workspace.get"), load<{ unread: number; notifications: Notice[] }>("notifications.list", { limit: 12 }), load<Counts>("home.counts"), load<Account[]>("accounts.list"), load<Platforms>("platforms.list"),
  ]);
  return (
    <div className="app">
      <Sidebar workspace={workspace.name} timezone={workspace.timezone} user={user.name ?? user.email} counts={counts} unread={unread} notices={notifications}
        accounts={accounts.map((a) => ({ id: a.id, platform: a.platform, handle: a.handle, status: a.status, platformName: platforms.find((p) => p.id === a.platform)?.name ?? a.platform }))}
        signOut={async () => { "use server"; await signOut({ redirectTo: "/signin" }); }} />
      <main className="main">{children}</main>
    </div>
  );
}
