// The menu at the top of every public page. The front page gets the same one, written into public/landing.html by scripts/demo/menu.ts.
// public/menu.js opens and closes it, and its look is in main-menu.css, so both kinds of page share all three.
import type { ReactNode } from "react";
import { agentPath, AGENTS } from "@/core/ai-agents";
import { pathOf, RIVALS } from "@/core/rivals";
import { OUR_AGENTS, ourPath } from "@/core/our-agents";
import { REPO } from "@/core/site";
import { toolPath, TOOLS } from "@/core/tools";
import { PLATFORMS } from "@/platforms";
import { Icon, type IconName } from "./icons";

const NEXT_TO = ["postiz", "buffer", "metricool", "feedhive", "hootsuite", "later", "typefully", "taplio", "chatgpt", "canva", "freelancer", "agency"];
const LINE: Record<string, IconName> = { freelancer: "person", agency: "people" };

type Item = { href: string; name: string; text?: string; tile: ReactNode };
const Pic = ({ src, size = 24 }: { src: string; size?: number }) => <img src={src} width={size} height={size} loading="lazy" alt="" />;
const Ink = ({ name, ink }: { name: IconName; ink: string }) => <span className="mm-ink" data-ink={ink}><Icon name={name} size={18} /></span>;
const Arrow = () => <svg className="mm-arrow" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 10h12M11 5l5 5-5 5" /></svg>;

const DOES: Item[] = [
  { href: "/features#start", name: "Set up from your website", text: "It reads your site and drafts a strategy", tile: <Ink name="link" ink="orange" /> },
  { href: "/features#writing", name: "Writing", text: "A version for every channel", tile: <Ink name="pen" ink="violet" /> },
  { href: "/features#approving", name: "Approving", text: "Nothing goes out without your yes", tile: <Ink name="shield" ink="green" /> },
  { href: "/features#publishing", name: "Publishing", text: "At the times you agreed to", tile: <Ink name="calendar" ink="blue" /> },
  { href: "/features#results", name: "Results", text: "Next to your own average", tile: <Ink name="chart" ink="pink" /> },
  { href: "/agent/seo", name: "SEO agent", text: "What to fix on your site first", tile: <Pic src="/agents/seo.svg" /> },
  { href: "/agent/geo", name: "GEO agent", text: "Whether AI names you", tile: <Pic src="/agents/geo.svg" /> },
  { href: "/agent/writer", name: "Writer agent", text: "Articles people search for", tile: <Pic src="/agents/writer.svg" /> },
  { href: "/agent/code", name: "Coding agent", text: "Site fixes as a pull request", tile: <Pic src="/agents/code.svg" /> },
];
const CHANNELS: Item[] = PLATFORMS.map((p) => {
  const { id } = p, own = OUR_AGENTS.find((a) => a.channel === id);
  return { href: own ? ourPath(own) : `/platforms#${id}`, name: `${p.name} agent`, text: p.formats.slice(0, 3).map((f, i) => (i ? f.name.toLowerCase() : f.name)).join(", "), tile: <Pic src={`/platforms/${id}.svg`} /> };
});
const COMPARE: Item[] = NEXT_TO.map((id) => {
  const r = RIVALS.find((x) => x.id === id)!;
  return { href: pathOf(r), name: r.name, text: r.what, tile: LINE[id] ? <Ink name={LINE[id]} ink="plain" /> : <Pic src={`/compare/${id}.webp`} /> };
});
/** By maker, down each column. Agents that aren't named here come last. */
const ORDER = ["claude", "claude-code", "claude-cowork", "claude-duet", "chatgpt", "codex", "openai-dots", "muse", "gemini", "gemini-cli", "grok", "grok-build", "grok-bot", "perplexity", "perplexity-computer", "manus"];
const place = (id: string) => (ORDER.indexOf(id) + 1 || 99);
const FOR_AGENTS: Item[] = [...AGENTS].sort((a, b) => place(a.id) - place(b.id)).map((a) => ({ href: agentPath(a), name: a.name, tile: <Pic src={`/agents/${a.logo}`} /> }));
const FREE: Item[] = TOOLS.map((t) => ({ href: toolPath(t), name: t.name, text: t.line, tile: t.channel ? <Pic src={`/platforms/${t.channel}.svg`} /> : <Ink name={t.icon![0]} ink={t.icon![1]} /> }));
const TEXT: [string, [string, string][]][] = [
  ["Learn", [["/blog", "Blog"], ["/features#start", "How it works"], ["/platforms#advice", "What the agents know"], ["/#questions", "Questions"]]],
  ["Developers", [["/mcp", "MCP server"], ["/api/v1/openapi.json", "API"], [`${REPO}/blob/main/docs/SELF_HOSTING.md`, "Self-hosting guide"], [REPO, "GitHub"]]],
  ["WePosted", [["/open-source", "Open source"], ["/terms", "Terms"], ["/privacy", "Privacy"], ["/refunds", "Refunds"]]],
];

const List = ({ items, at, wide }: { items: Item[]; at: string; wide?: 2 | 3 }) => (
  <ul className="mm-items" data-cols={wide}>{items.map((x) => <li key={x.href}><a href={x.href} aria-current={x.href === at ? "page" : undefined}><span className="mm-tile">{x.tile}</span><span><b>{x.name}</b>{x.text && <small>{x.text}</small>}</span></a></li>)}</ul>
);
const Bar = ({ href, name, text, icon, children }: { href: string; name: string; text: string; icon: IconName; children?: ReactNode }) => (
  <a className="mm-bar" href={href}><span className="mm-tile"><Icon name={icon} size={18} /></span><span><b>{name}</b><small>{text}</small></span>{children}<Arrow /></a>
);
const Card = ({ href, name, text, go, children }: { href: string; name: string; text: string; go: string; children: ReactNode }) => (
  <a className="mm-card" href={href}>{children}<b>{name}</b><small>{text}</small><span className="mm-go">{go}<Arrow /></span></a>
);

/** Each heading, the pages it stands for, and what opens under it. */
export const MENU: { name: string; id?: string; href?: string; pages: RegExp; panel?: (at: string) => ReactNode }[] = [
  { name: "Product", id: "product", pages: /^\/(features|mcp|agent)/, panel: (at) => (
    <div className="mm-two" data-split="product">
      <div><p>What it does</p><List items={DOES} at={at} wide={2} /><Bar href="/features" name="Features" text="Everything it does, on one page" icon="bullets" /></div>
      <div><p>For agents</p><List items={FOR_AGENTS} at={at} wide={3} /></div>
    </div>) },
  { name: "Channels", id: "channels", pages: /^\/platforms/, panel: (at) => (
    <div className="mm-two">
      <div><List items={CHANNELS} at={at} wide={3} /><Bar href="/mcp" name="WePosted MCP server" text="Use it inside ChatGPT, Claude and Codex" icon="plug"><span className="mm-row">{[...new Set(AGENTS.map((a) => a.logo))].slice(0, 12).map((l) => <Pic key={l} src={`/agents/${l}`} size={20} />)}</span></Bar></div>
      <Card href="/platforms" name={`All ${PLATFORMS.length} channels`} text="Each with its own agent, limits and way to connect." go="See every channel"><span className="mm-all">{PLATFORMS.map((p) => <Pic key={p.id} src={`/platforms/${p.id}.svg`} />)}</span></Card>
    </div>) },
  { name: "Compare", id: "compare", pages: /^\/compare/, panel: (at) => (
    <div className="mm-two">
      <div><List items={COMPARE} at={at} wide={3} /><a className="mm-bar mm-mid" href="/compare"><b>See all {RIVALS.length} comparisons</b><Arrow /></a></div>
      <Card href="/#costs" name="What the work costs" text="Separate tools, a freelancer or an agency, next to WePosted." go="See the costs"><span className="mm-pair"><span><Icon name="people" size={20} /></span><span><Icon name="person" size={20} /></span><span><Icon name="chart" size={20} /></span></span></Card>
    </div>) },
  { name: "Pricing", href: "/pricing", pages: /^\/pricing/ },
  { name: "Resources", id: "resources", pages: /^\/(tools|blog|open-source|terms|privacy|refunds)/, panel: (at) => (
    <div className="mm-two" data-split="text">
      <div><p>Free tools</p><List items={FREE} at={at} wide={3} /><Bar href="/tools" name="All free tools" text="No account needed" icon="bullets" />
        <div className="mm-text">{TEXT.map(([name, links]) => <div key={name}><p>{name}</p><ul>{links.map(([href, label]) => <li key={href}><a href={href} aria-current={href === at ? "page" : undefined}>{label}</a></li>)}</ul></div>)}</div></div>
      <Card href="/open-source" name="Run your own copy for $0" text="The whole app is open source. You bring a server and your own keys." go="See how"><code className="mm-code"><span>git clone</span> weposted<br /><span>docker compose</span> up -d</code></Card>
    </div>) },
];

export const Menu = ({ at }: { at: string }) => (
  <nav aria-label="Main" className="mm">
    <button type="button" className="mm-open" aria-expanded="false" aria-controls="mm-list"><Icon name="menu" size={20} /><span>Menu</span></button>
    <ul id="mm-list">{MENU.map(({ name, id, href, pages, panel }) => {
      const here = pages.test(at) || undefined;
      return panel ? (
        <li key={name}><button type="button" aria-expanded="false" aria-controls={`mm-${id}`} data-here={here}>{name}<Icon name="down" size={14} /></button><div className="mm-panel" id={`mm-${id}`} hidden>{panel(at)}</div></li>
      ) : <li key={name}><a href={href} aria-current={here && "page"}>{name}</a></li>;
    })}<li className="mm-phone"><a href="/signin">Log in</a></li></ul>
  </nav>
);
