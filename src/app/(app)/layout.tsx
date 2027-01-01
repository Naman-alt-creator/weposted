import { signOut } from "@/auth";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { isFounder, runsServer } from "@/core/access";
import { agentName } from "@/core/agents";
import { accessOf, approvalLinksOn, billingOn } from "@/core/plans";
import { PLATFORMS } from "@/platforms";
import { load, viewer } from "@/server/page";
import { Chat } from "@/ui/chat";
import { Sidebar } from "@/ui/nav";
import { Remember } from "@/ui/remember";
import type { AgentRow, Brand, BrandRow, Counts, Notice, Workspace } from "@/ui/types";

export const metadata: Metadata = { robots: { index: false } };

/** `modal` is the window a post is written in. It opens over whatever page someone is on (see @modal). */
export default async function AppLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const { user, caller } = await viewer();
  const [workspace, { unread, notifications }, counts, { agents }, brand, brands, access, jar] = await Promise.all([
    load<Workspace>("workspace.get"), load<{ unread: number; notifications: Notice[] }>("notifications.list", { limit: 12 }), load<Counts>("home.counts"), load<{ agents: AgentRow[] }>("agents.list"), load<Brand>("brand.get"), load<BrandRow[]>("brands.list"),
    accessOf(caller.workspaceId!), cookies(),
  ]);
  return (
    <>
      <div className={`app${approvalLinksOn() ? "" : " solo"}`} data-brand={workspace.id}>
        <Remember />
        <a className="skip" href="#page-content">Skip to content</a>
        <Sidebar brands={brands} workspace={workspace.name} website={brand.website} timezone={workspace.timezone} user={user.name ?? user.email} plan={billingOn() ? access.plan?.name ?? "No plan" : user.name ? user.email : ""} counts={counts} unread={unread} notices={notifications} agents={agents} always={PLATFORMS.filter((p) => p.threads).map(({ id, name }) => ({ id, name }))}
          more={<>{isFounder(user.email) ? <a className="opt" href="/blog-editor">Write the blog</a> : null}{runsServer(user.email) ? <Link className="opt" href="/status">Server status</Link> : null}</>} // drawn here, so nobody else is sent even its name
          signOut={async () => { "use server"; await signOut({ redirectTo: "/signin" }); }} />
        <main className="main" id="page-content" tabIndex={-1}>
          {!brands.find((b) => b.open)?.covered && <p className="strip" role="note"><b style={{ fontWeight: 500 }}>This brand isn&apos;t on a paid plan right now.</b> You can draft its strategy. Writing posts, connecting channels and publishing need one. <Link className="link" href="/settings/plan">See plans</Link></p>}
          {children}
        </main>
        <Chat key={workspace.id} brand={workspace.id} agents={agents} offered={PLATFORMS.map((p) => ({ platform: p.id, platformName: p.name, name: agentName(p.id) }))} closed={jar.get("weposted_chat")?.value === "closed"} />
      </div>
      {modal}
    </>
  );
}
