// The price list on the public pages: what each plan includes, with an icon for each point and the channels themselves.
import type { ReactNode } from "react";
import { AGENTS } from "@/core/ai-agents";
import { PLANS, type Plan } from "@/core/plans";
import { REPO } from "@/core/site";
import { PLATFORMS } from "@/platforms";
import { Icon, type IconName } from "./icons";
import s from "./site.module.css";

const WHOM: Record<string, string> = { starter: "For one person and one brand", pro: "For a few brands and more channels", agency: "For teams and their clients" };
const FIRST = ["linkedin", "x", "instagram", "threads", "reddit", "tiktok", "youtube", "bluesky"];
const icon = (id: string, size: number) => { const p = PLATFORMS.find((x) => x.id === id)!; return <img key={id} src={`/platforms/${id}.svg`} width={size} height={size} loading="lazy" alt={p.name} title={p.name} />; };

const Point = ({ name, ink, children }: { name: IconName; ink: string; children: ReactNode }) => <li><span data-ink={ink} style={{ display: "contents" }}><Icon name={name} size={20} /></span><span>{children}</span></li>;
/** The channels a plan reaches: a first row of them, or every one when the plan has them all. */
const Channels = ({ all, children }: { all: boolean; children: ReactNode }) => (
  <><Point name="send" ink="orange">{children}</Point><li><span className={s.lots}>{(all ? PLATFORMS.map((p) => p.id) : FIRST).map((id) => icon(id, 22))}{!all && <small>+{PLATFORMS.length - FIRST.length} more</small>}</span></li></>
);
const X = ({ children }: { children: ReactNode }) => <li><img src="/platforms/x.svg" width={20} height={20} alt="" /><span>{children}</span></li>;

const Gets = ({ p }: { p: Plan }) => (
  <ul className={s.gets}>
    <Channels all={p.channels === Infinity}>{p.channels === Infinity ? `All ${PLATFORMS.length} channels` : `Any ${p.channels} of ${PLATFORMS.length} channels`}</Channels>
    <Point name="box" ink="blue">{p.brands === 1 ? "1 brand, with its own strategy" : `${p.brands} brands, each with its own strategy`}</Point>
    <Point name="write" ink="violet">{p.drafts} AI drafts a month</Point>
    <X>{p.ownAppOnly ? "X posts through your own X app, no limit" : `${p.paidPosts} X posts a month, ${p.paidLinks} with a link`}</X>
    <Point name="calendar" ink="blue">No limit on posts anywhere else</Point>
    <Point name="shield" ink="green">Nothing goes out without your yes</Point>
    <Point name="chart" ink="pink">Results next to your own average</Point>
    {p.learning && <Point name="pen" ink="violet">Learns from your edits</Point>}
    {p.team && <><Point name="people" ink="orange">Unlimited teammates</Point><Point name="link" ink="green">Approval links for clients</Point></>}
    <Point name="plug" ink="teal">Works inside {AGENTS.length} AI agents, over MCP</Point>
  </ul>
);

/** `as`: the heading level that fits the page around it. */
export const Prices = ({ as: H = "h3" }: { as?: "h2" | "h3" }) => (
  <div className={s.prices} data-plain>
    <ul>{PLANS.map((p) => (
      <li key={p.id} data-mid={p.id === "pro" || undefined}>
        <H className={s.plan}>{p.name}{p.id === "pro" && <span className={s.pill}>Learns from your edits</span>}</H>
        <p className={s.cost}><b>${p.price / 100}</b>a month</p>
        <p className={s.whom}>{WHOM[p.id]}</p>
        <a className={p.id === "pro" ? `${s.b} ${s.ink}` : s.b} href="/signin">Choose {p.name}</a>
        <p className={s.calm}>Full refund in the first 7 days</p>
        <Gets p={p} />
      </li>
    ))}</ul>
    <div className={s.self}>
      <div><H className={s.plan}>Self-hosted</H><p className={s.cost}><b>$0</b>on your own server</p></div>
      <ul className={s.gets}>
        <Point name="check" ink="green">Every feature, no limits</Point>
        <Point name="send" ink="orange">All {PLATFORMS.length} channels, with your own API keys</Point>
        <Point name="write" ink="violet">Your own AI key</Point>
        <Point name="code" ink="teal">Open source under AGPL-3.0</Point>
      </ul>
      <a className={s.b} href={`${REPO}#quick-start`}>Get the code</a>
    </div>
  </div>
);
