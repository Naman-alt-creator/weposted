"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "./api";
import { useAction } from "./feedback";
import { date } from "./format";
import { AgentTile, Glyph, Icon, ORGANIC, type IconName } from "./icons";
import { Instructions } from "./instructions";
import { Menu } from "./menu";
import type { AgentRow, BrandRow, Counts, Notice } from "./types";

type Props = { brands: BrandRow[]; workspace: string; website: string | null; timezone: string; user: string; plan: string; counts: Counts; agents: AgentRow[]; /** Agents that work without a connected account. */ always: { id: string; name: string }[]; unread: number; notices: Notice[]; more?: React.ReactNode; signOut: () => Promise<void> };
/** Where one of the files is edited still counts as being in Context. */
const EDITS: Record<string, string> = { "/strategy": "/context", "/settings/brand-voice": "/context", "/settings/pillars": "/context", "/settings/signatures": "/context" };
const LIBRARY = [["/drafts", "Drafts"], ["/media", "Media"], ["/templates", "Templates"]] as const;

export function Sidebar({ brands, workspace, website, timezone, user, plan, counts, agents, always, unread, notices, more, signOut }: Props) {
  const at = usePathname(), path = EDITS[at] ?? at;
  const [open, setOpen] = useState(false);
  const [telling, setTelling] = useState<AgentRow | null>(null);
  useEffect(() => setOpen(false), [at]);
  const here = (href: string) => (path === href || path.startsWith(`${href}/`) ? "page" as const : undefined);
  const item = (href: string, label: string, icon: IconName, count?: number) => (
    <Link key={href} className="item" href={href} aria-current={here(href)}><Icon name={icon} size={16} /><span className="grow">{label}</span>{count ? <span className="meta num">{count}</span> : null}</Link>
  );
  return (
    <aside className={`side${open ? " open" : ""}`}>
      <div className="side-in">
        <div className="first">
          <Brands brands={brands} name={workspace} website={website} />
          <button type="button" className="btn icon menu-btn" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}><Icon name={open ? "close" : "menu"} /></button>
        </div>
        <Link className="btn new" href="/compose"><Icon name="plus" size={16} />New post</Link>
        <div className="rest">
          <nav aria-label="Main">
            {item("/home", "Home", "home", counts.feed)}{item("/analytics", "Analytics", "chart")}{item("/context", "Context", "folder")}
            {item("/week", "This week", "week")}{item("/calendar", "Calendar", "calendar")}{item("/queue", "Queue", "clock", counts.scheduled)}
            <details open={LIBRARY.some(([href]) => here(href))}><summary className="item"><Icon name="library" size={16} /><span className="grow">Library</span><Icon name="down" size={14} /></summary>
              <div className="sub">{LIBRARY.map(([href, name]) => <Link key={href} className="item" href={href} aria-current={here(href)}><span className="grow">{name}</span>{href === "/drafts" && counts.drafts ? <span className="meta num">{counts.drafts}</span> : null}</Link>)}</div></details>
          </nav>
          <nav aria-label="Channels">
            <Link href="/channels" className="label"><span>Channels</span><span>Manage</span></Link>
            {agents.map((a) => <div key={a.platform} className="with-more"><Link className="item" href={`/agents/${a.platform}`} aria-current={here(`/agents/${a.platform}`)} title={a.accounts.map((x) => x.handle).join(", ")}><Glyph id={a.platform} name={a.platformName} size="s" /><span className="clip grow">{a.name}</span>{a.accounts.some((x) => x.status === "expired") && <span className="err meta">Reconnect</span>}</Link><button type="button" className="more" aria-label={`Instructions for the ${a.name}`} title="Give it instructions" onClick={() => setTelling(a)}><Icon name="more" size={16} /></button></div>)}
            {always.filter((x) => !agents.some((a) => a.platform === x.id)).map((x) => <Link key={x.id} className="item" href={`/agents/${x.id}`} aria-current={here(`/agents/${x.id}`)}><Glyph id={x.id} name={x.name} size="s" /><span className="clip grow">{x.name} agent</span></Link>)}
            <Link className="item muted" href="/channels"><Icon name="plus" size={16} /><span>{agents.length ? "Connect another channel" : "Connect your first channel"}</span></Link>
          </nav>
          <nav aria-label="Organic">
            <span className="label">Organic</span>
            {ORGANIC.map(([id, name]) => <Link key={id} className="item" href={`/agents/${id}`} aria-current={here(`/agents/${id}`)}><AgentTile id={id} size="s" /><span className="clip grow">{name}</span></Link>)}
          </nav>
          <div className="set end">
            <Notifications unread={unread} notices={notices} timezone={timezone} />
            <Menu className="item user" up name={`${user}. Account`} label={<><span className="tile-mark face" aria-hidden>{user.slice(0, 1).toUpperCase()}</span><span className="grow two-lines"><span className="clip">{user}</span>{plan && <span className="meta clip">{plan}</span>}</span><Icon name="updown" size={14} /></>}>
              <Link className="opt" href="/settings">Settings</Link>{more}
              <form action={signOut}><button className="opt">Sign out</button></form>
            </Menu>
          </div>
        </div>
      </div>
      {telling && <Instructions key={telling.platform} platform={telling.platform} platformName={telling.platformName} onClose={() => setTelling(null)} />}
    </aside>
  );
}

/** The brand, and for someone who made more than one before WePosted kept to one, the way to the others. */
function Brands({ brands, name, website }: { brands: BrandRow[]; name: string; website: string | null }) {
  const { busy, run } = useAction();
  const site = website?.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
  const who = <><span className="tile-mark" aria-hidden>{name.slice(0, 1).toUpperCase()}</span><span className="grow two-lines"><span className="clip">{name}</span>{site && <span className="meta clip">{site}</span>}</span></>;
  if (brands.length < 2) return <Link className="item who" href="/settings/workspace" title="Brand settings">{who}</Link>;
  // Everything on screen belongs to the brand, so switching starts from a fresh page.
  return (
    <Menu className="item who" name={`${name}. Switch brand`} label={<>{who}<Icon name="updown" size={14} /></>}>
      {brands.map((b) => (
        <button key={b.id} type="button" className="opt" aria-current={b.open || undefined} disabled={!!busy} onClick={() => { if (!b.open) run(b.id, async () => { await api("POST", `/brands/${b.id}/open`); window.location.assign("/home"); await new Promise(() => {}); }); }}>
          <span className="tile-mark face" aria-hidden>{b.name.slice(0, 1).toUpperCase()}</span><span className="clip grow">{b.name}</span>{!b.covered && <span className="meta">No plan</span>}
        </button>
      ))}
    </Menu>
  );
}

const target = (n: Notice) => (n.type.startsWith("agent:") ? `/agents/${n.type.slice(6)}` : n.type.startsWith("week_") ? "/week" : n.type === "summary_ready" ? "/week?week=last" : n.type === "analysis" ? "/home" : n.type === "learned" ? "/settings/brand-voice#learned" : n.postId ? `/compose/${n.postId}` : "/channels");

function Notifications({ unread, notices, timezone }: { unread: number; notices: Notice[]; timezone: string }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const read = (ids?: string[]) => run("read", async () => { await api("POST", "/notifications/read", { ids }); router.refresh(); });
  return (
    <Menu className="item" up name={unread ? `Notifications, ${unread} unread` : "Notifications"} label={<><Icon name="bell" size={16} /><span className="grow">Notifications</span>{unread > 0 && <span className="err num">{unread}</span>}</>}>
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
