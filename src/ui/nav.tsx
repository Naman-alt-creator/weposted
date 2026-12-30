"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "./api";
import { Dialog, useAction } from "./feedback";
import { date } from "./format";
import { AgentTile, Glyph, Icon, type IconName } from "./icons";
import { Instructions } from "./instructions";
import { Menu } from "./menu";
import type { AgentRow, BrandRow, Counts, Notice } from "./types";

type Props = { brands: BrandRow[]; workspace: string; website: string | null; timezone: string; user: string; plan: string; counts: Counts; agents: AgentRow[]; /** Agents that work without a connected account. */ always: { id: string; name: string }[]; unread: number; notices: Notice[]; more?: React.ReactNode; signOut: () => Promise<void> };
/** The files read most. The rest are on the Context page. */
const CONTEXT = [["/context/product-information", "Product information"], ["/context/positioning", "Positioning"], ["/context/content-strategy", "Content strategy"], ["/context/brand-voice", "Brand voice"], ["/context/content-pillars", "Content pillars"]] as const;
/** Where a file is edited still counts as being in that file. */
const EDITS: Record<string, string> = { "/strategy": "/context/content-strategy", "/settings/brand-voice": "/context/brand-voice", "/settings/pillars": "/context/content-pillars", "/settings/signatures": "/context" };
const ORGANIC = [["seo", "SEO agent"], ["aeo", "AEO agent"], ["geo", "GEO agent"], ["writer", "Writer agent"], ["code", "Coding agent"]] as const;
const LIBRARY = [["/drafts", "Drafts"], ["/media", "Media"], ["/templates", "Templates"]] as const;

export function Sidebar({ brands, workspace, website, timezone, user, plan, counts, agents, always, unread, notices, more, signOut }: Props) {
  const at = usePathname(), path = EDITS[at] ?? at;
  const [open, setOpen] = useState(false);
  const [telling, setTelling] = useState<AgentRow | null>(null);
  useEffect(() => setOpen(false), [at]);
  const here = (href: string) => (path === href || path.startsWith(`${href}/`) ? "page" as const : undefined);
  const item = (href: string, label: string, icon: IconName | null, count?: number) => (
    <Link key={href} className="item" href={href} aria-current={here(href)}>{icon && <Icon name={icon} size={16} />}<span className="grow">{label}</span>{count ? <span className="meta num">{count}</span> : null}</Link>
  );
  const group = (label: string, icon: IconName, links: readonly (readonly [string, string])[], unfolded: boolean, page?: string) => (
    <details open={unfolded || links.some(([href]) => here(href))}><summary className="item"><Icon name={icon} size={16} />{page ? <Link className="grow" href={page} aria-current={path === page ? "page" : undefined}>{label}</Link> : <span className="grow">{label}</span>}<Icon name="down" size={14} /></summary>
      <div className="sub">{links.map(([href, name]) => item(href, name, page ? "file" : null, href === "/drafts" ? counts.drafts : undefined))}</div></details>
  );
  return (
    <aside className={`side${open ? " open" : ""}`}>
      <div className="side-in">
        <div className="first">
          <div className="brand-card">
            <Brands brands={brands} name={workspace} website={website} />
            <nav className="seg" aria-label="Overview"><Link href="/home" aria-current={here("/home")}><Icon name="home" size={16} />Home</Link><Link href="/analytics" aria-current={here("/analytics")}><Icon name="chart" size={16} />Analytics</Link></nav>
          </div>
          <button type="button" className="btn icon menu-btn" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}><Icon name={open ? "close" : "menu"} /></button>
        </div>
        <Link className="btn primary" href="/compose"><Icon name="plus" size={16} />New post</Link>
        <div className="rest">
          <nav aria-label="Main">
            {item("/home", "To do", "todo", counts.todo)}
            {group("Context", "folder", CONTEXT, true, "/context")}
            {group("Library", "library", LIBRARY, false)}
            {item("/week", "This week", "week")}{item("/calendar", "Calendar", "calendar")}{item("/queue", "Queue", "clock", counts.scheduled)}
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

/** The brand that is open, and the way to another one. */
function Brands({ brands, name, website }: { brands: BrandRow[]; name: string; website: string | null }) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const { busy, run } = useAction();
  const site = website?.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
  // Everything on screen belongs to the brand, so switching starts from a fresh page.
  const go = (to: string) => { window.location.assign(to); return new Promise(() => {}); };
  return (
    <>
      <Menu className="item who" name={`${name}. Switch brand`} label={<><span className="tile-mark" aria-hidden>{name.slice(0, 1).toUpperCase()}</span><span className="grow two-lines"><span className="clip">{name}</span>{site && <span className="meta clip">{site}</span>}</span><Icon name="updown" size={14} /></>}>
        {brands.map((b) => (
          <button key={b.id} type="button" className="opt" aria-current={b.open || undefined} disabled={!!busy || !b.canOpen} onClick={() => { if (!b.open) run(b.id, async () => { await api("POST", `/brands/${b.id}/open`); await go("/home"); }); }}>
            <span className="tile-mark face" aria-hidden>{b.name.slice(0, 1).toUpperCase()}</span><span className="clip grow">{b.name}</span>{!b.canOpen ? <span className="meta">No access</span> : !b.covered && <span className="meta">No plan</span>}
          </button>
        ))}
        <button type="button" className="opt" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Add a brand</button>
      </Menu>
      {adding && <Dialog title="Add a brand" onClose={() => setAdding(false)}>
        <form className="section" style={{ gap: 20 }} onSubmit={(e) => { e.preventDefault(); run("add", async () => { await api("POST", "/workspace", { name: title, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" }); await go("/onboarding?step=goals"); }); }}>
          <div className="field"><label htmlFor="brand-name">Its name</label><input id="brand-name" autoFocus required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /><span className="help">It gets its own strategy, voice, channels and posts.</span></div>
          <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button className="btn primary" disabled={!!busy || !title.trim()}>{busy ? "Adding…" : "Add brand"}</button></div>
        </form>
      </Dialog>}
    </>
  );
}

const target = (n: Notice) => (n.type.startsWith("agent:") ? `/agents/${n.type.slice(6)}` : n.type.startsWith("week_") ? "/week" : n.type === "summary_ready" ? "/week?week=last" : n.type === "learned" ? "/settings/brand-voice#learned" : n.postId ? `/compose/${n.postId}` : "/channels");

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
