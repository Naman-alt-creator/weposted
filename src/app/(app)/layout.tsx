import { signOut } from "@/auth";
import Link from "next/link";
import { assertTeam } from "@/core/plans";
import { load, viewer } from "@/server/page";
import { Sidebar } from "@/ui/nav";
import type { Account, BrandRow, Counts, Notice, Platforms, Workspace } from "@/ui/types";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, caller } = await viewer();
  const [workspace, { unread, notifications }, counts, accounts, { platforms }, brands, team] = await Promise.all([
    load<Workspace>("workspace.get"), load<{ unread: number; notifications: Notice[] }>("notifications.list", { limit: 12 }), load<Counts>("home.counts"), load<Account[]>("accounts.list"), load<Platforms>("platforms.list"), load<BrandRow[]>("brands.list"), assertTeam(caller.workspaceId!, "").then(() => true, () => false),
  ]);
  return (
    <div className={`app${team ? "" : " solo"}`} data-brand={workspace.id}>
      <Sidebar brands={brands} workspace={workspace.name} timezone={workspace.timezone} user={user.name ?? user.email} counts={counts} unread={unread} notices={notifications}
        accounts={accounts.map((a) => ({ id: a.id, platform: a.platform, handle: a.handle, status: a.status, platformName: platforms.find((p) => p.id === a.platform)?.name ?? a.platform }))}
        signOut={async () => { "use server"; await signOut({ redirectTo: "/signin" }); }} />
      <main className="main">
        {!brands.find((b) => b.open)?.covered && <p className="strip" role="note"><b style={{ fontWeight: 500 }}>This brand isn&apos;t on a paid plan right now.</b> You can draft its strategy. Writing posts, connecting channels and scheduling need one. <Link className="link" href="/settings/plan">See plans</Link></p>}
        {children}
      </main>
    </div>
  );
}
