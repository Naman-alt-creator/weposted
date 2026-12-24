import Link from "next/link";
import { load } from "@/server/page";
import { Mark } from "@/ui/icons";
import { Bell, Links } from "@/ui/nav";
import type { Notice, Workspace } from "@/ui/types";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [workspace, { unread, notifications }] = await Promise.all([load<Workspace>("workspace.get"), load<{ unread: number; notifications: Notice[] }>("notifications.list", { limit: 12 })]);
  return (
    <div className="app">
      <header className="side">
        <Link href="/" className="wordmark"><Mark /> <span>WePosted</span></Link>
        <Links />
        <div className="side-end">
          <Bell unread={unread} notices={notifications} timezone={workspace.timezone} />
          <p className="space clip">{workspace.name}</p>
        </div>
      </header>
      <main className="page">{children}</main>
    </div>
  );
}
