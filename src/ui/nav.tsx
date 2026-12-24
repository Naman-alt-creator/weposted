"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { api } from "./api";
import { useAction } from "./feedback";
import { date } from "./format";
import { Icon, type IconName } from "./icons";
import type { Notice } from "./types";

const PAGES: [href: string, label: string, icon: IconName][] = [["/", "Home", "home"], ["/create", "Create", "create"], ["/calendar", "Calendar", "calendar"], ["/analytics", "Analytics", "analytics"], ["/settings", "Settings", "settings"]];

export function Links() {
  const path = usePathname();
  return (
    <nav className="links" aria-label="Main">
      {PAGES.map(([href, label, icon]) => (
        <Link key={href} href={href} aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined}><Icon name={icon} /><span>{label}</span></Link>
      ))}
    </nav>
  );
}

const target = (n: Notice) => (n.postId ? `/create/${n.postId}` : "/settings");

export function Bell({ unread, notices, timezone }: { unread: number; notices: Notice[]; timezone: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  const router = useRouter();
  const { busy, run } = useAction();
  useEffect(() => { ref.current?.removeAttribute("open"); }, [path]);
  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) ref.current?.removeAttribute("open");
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, []);
  const read = (ids?: string[]) => run("read", async () => { await api("POST", "/notifications/read", { ids }); router.refresh(); });
  return (
    <details className="bell" ref={ref}>
      <summary aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}><Icon name="bell" /><span>Notifications</span>{unread > 0 && <span className="meta alert">{unread}</span>}</summary>
      <div className="pop">
        <div className="head"><h3>Notifications</h3>{unread > 0 && <button className="link" disabled={!!busy} onClick={() => read()}>Mark all as read</button>}</div>
        {notices.length ? (
          <ul>
            {notices.map((n) => (
              <li key={n.id}>
                <Link className="row" href={target(n)} onClick={() => { if (!n.readAt) read([n.id]); }}>
                  <span className="grow"><span className="title" style={{ fontWeight: n.readAt ? 400 : 500 }}>{n.title}</span><br /><span className="muted">{n.body}</span></span>
                  <span className="meta">{date(n.createdAt, timezone)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="empty">Nothing yet. WePosted tells you here if a post fails or needs you.</p>}
      </div>
    </details>
  );
}
