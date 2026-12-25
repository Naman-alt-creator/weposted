"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "./api";
import { useAction } from "./feedback";
import { date } from "./format";
import { Glyph, Icon } from "./icons";
import { Menu } from "./menu";
import type { Account, Counts, Notice } from "./types";

type Props = { workspace: string; timezone: string; user: string; counts: Counts; accounts: (Pick<Account, "id" | "platform" | "handle" | "status"> & { platformName: string })[]; unread: number; notices: Notice[]; signOut: () => Promise<void> };

export function Sidebar({ workspace, timezone, user, counts, accounts, unread, notices, signOut }: Props) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const item = (href: string, label: string, count?: number) => (
    <Link className="item" href={href} aria-current={path === href || path.startsWith(`${href}/`) ? "page" : undefined}>{label}{count ? <span className="meta num">{count}</span> : null}</Link>
  );
  return (
    <aside className={`side${open ? " open" : ""}`}>
      <div className="side-in">
        <div className="first">
          <div className="who"><span className="tile-mark" aria-hidden>{workspace.slice(0, 1).toUpperCase()}</span><span className="clip">{workspace}</span></div>
          <button type="button" className="btn icon menu-btn" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}><Icon name={open ? "close" : "menu"} /></button>
        </div>
        {/* A new post always starts on an empty page, also when one was just begun at this address. */}
        <Link className="btn primary" href="/compose" onClick={(e) => { if (path.startsWith("/compose") && !e.metaKey && !e.ctrlKey) { e.preventDefault(); location.assign("/compose"); } }}><Icon name="plus" size={16} />New post</Link>
        <div className="rest">
          <nav aria-label="Main">
            {item("/compose", "Compose")}{item("/strategy", "Strategy")}{item("/week", "Week")}{item("/calendar", "Calendar")}{item("/queue", "Queue", counts.scheduled)}{item("/drafts", "Drafts", counts.drafts)}{item("/media", "Media")}{item("/templates", "Templates")}{item("/analytics", "Analytics")}
          </nav>
          <div>
            <Link href="/channels" className="label"><span>Channels</span><span>Manage</span></Link>
            <div className="set">
              {accounts.map((a) => <Link key={a.id} className="item" href="/channels" title={a.platformName}><Glyph id={a.platform} name={a.platformName} size="s" /><span className="clip grow">{a.handle}</span>{a.status === "expired" && <span className="err">Reconnect</span>}</Link>)}
              {!accounts.length && <Link className="item muted" href="/channels">Connect your first channel</Link>}
            </div>
          </div>
          <div className="set end">
            <Notifications unread={unread} notices={notices} timezone={timezone} />
            {item("/settings", "Settings")}
            <Menu className="item" up label={<><span className="tile-mark face" aria-hidden>{user.slice(0, 1).toUpperCase()}</span><span className="clip">{user}</span></>}>
              <form action={signOut}><button className="opt">Sign out</button></form>
            </Menu>
          </div>
        </div>
      </div>
    </aside>
  );
}

const target = (n: Notice) => (n.type.startsWith("week_") ? "/week" : n.type === "summary_ready" ? "/week?week=last" : n.type === "learned" ? "/settings/brand-voice#learned" : n.postId ? `/compose/${n.postId}` : "/channels");

function Notifications({ unread, notices, timezone }: { unread: number; notices: Notice[]; timezone: string }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const read = (ids?: string[]) => run("read", async () => { await api("POST", "/notifications/read", { ids }); router.refresh(); });
  return (
    <Menu className="item" up name={unread ? `Notifications, ${unread} unread` : "Notifications"} label={<><span className="grow">Notifications</span>{unread > 0 && <span className="err num">{unread}</span>}</>}>
      <div className="pad" style={{ width: 320, maxWidth: "calc(100vw - 48px)" }}>
        <div className="between"><h2>Notifications</h2>{unread > 0 && <button className="link" disabled={!!busy} onClick={() => read()}>Mark all as read</button>}</div>
        {notices.length ? (
          <ul className="rows">
            {notices.map((n) => (
              <li key={n.id}>
                <Link className="row" style={{ alignItems: "baseline" }} href={target(n)} onClick={() => { if (!n.readAt) read([n.id]); }}>
                  <span className="grow"><span style={{ fontWeight: n.readAt ? 400 : 500 }}>{n.title}</span><br /><span className="muted">{n.body}</span></span>
                  <span className="meta">{date(n.createdAt, timezone)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="muted">Nothing yet. WePosted tells you here when your week is ready, how the last one went, and if a post fails or needs you.</p>}
      </div>
    </Menu>
  );
}
