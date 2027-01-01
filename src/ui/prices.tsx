// The price list on the public pages: what each plan includes, with an icon for each point and the channels themselves.
import type { ReactNode } from "react";
import { AGENTS } from "@/core/ai-agents";
import { PLANS, type Plan } from "@/core/plans";
import { REPO } from "@/core/site";
import { PLATFORMS } from "@/platforms";
import { Icon, type IconName } from "./icons";
import s from "./site.module.css";

const WHOM: Record<string, string> = { starter: "For a post or two a day, and two articles a week", pro: "For articles and Reddit replies most days too" };
const icon = (id: string, size: number) => { const p = PLATFORMS.find((x) => x.id === id)!; return <img key={id} src={`/platforms/${id}.svg`} width={size} height={size} loading="lazy" alt={p.name} title={p.name} />; };

const Point = ({ name, ink, children }: { name: IconName; ink: string; children: ReactNode }) => <li><span data-ink={ink} style={{ display: "contents" }}><Icon name={name} size={20} /></span><span>{children}</span></li>;
/** How many accounts a plan connects, and the channels they can be on. */
const Channels = ({ children }: { children: ReactNode }) => (
  <><Point name="send" ink="orange">{children}</Point><li><span className={s.lots}>{PLATFORMS.map((p) => icon(p.id, 22))}</span></li></>
);
const X = ({ children }: { children: ReactNode }) => <li><img src="/platforms/x.svg" width={20} height={20} alt="" /><span>{children}</span></li>;

const Gets = ({ p }: { p: Plan }) => (
  <ul className={s.gets}>
    <Channels>One account on each of {PLATFORMS.length} channels, with an agent for every one</Channels>
    <Point name="box" ink="blue">1 brand, with its own strategy</Point>
    <Point name="write" ink="violet">{p.drafts} AI drafts a month</Point>
    <Point name="image" ink="green">{p.extras.picture} AI pictures a month</Point>
    <Point name="pen" ink="pink">{p.extras.article} articles a month for your site</Point>
    <li><img src="/platforms/reddit.svg" width={20} height={20} alt="" /><span>{p.extras.reply} Reddit replies a month, drafted for you to post</span></li>
    <Point name="radar" ink="violet">{p.tracked} questions tracked in AI answers, asked twice a month</Point>
    <Point name="globe" ink="green">SEO checks every day, up to {p.pages} pages</Point>
    <Point name="radar" ink="orange">{p.rivals} competitors’ sites watched for new pages</Point>
    <Point name="answer" ink="green">{p.extras.answer} checks a month of which questions your pages answer</Point>
    <Point name="code" ink="blue">{p.extras.fix} pull requests a month, with up to 5 site fixes in each</Point>
    <X>{p.paidPosts} X posts a month{p.paidLinks ? `, ${p.paidLinks} with a link` : ", without links"}</X>
    <Point name="calendar" ink="blue">No limit on posts anywhere else</Point>
    <Point name="shield" ink="green">Nothing goes out without your yes</Point>
    <Point name="chart" ink="pink">Post results, website visits and search numbers</Point>
    {p.releases && <Point name="code" ink="orange">Posts from your GitHub releases</Point>}
    {p.refresh && <Point name="write" ink="green">New versions of pages that lose clicks in Google</Point>}
    {p.ownKey && <Point name="key" ink="blue">No limits on AI work with your own OpenAI key</Point>}
    {p.learning && <Point name="pen" ink="violet">Learns from your edits</Point>}
    <Point name="plug" ink="blue">Works inside {AGENTS.length} AI agents, over MCP</Point>
  </ul>
);

/** `as`: the heading level that fits the page around it. */
export const Prices = ({ as: H = "h3" }: { as?: "h2" | "h3" }) => (
  <div className={s.prices} data-plain>
    <ul>{PLANS.map((p) => (
      <li key={p.id} data-mid={p.id === "pro" || undefined}>
        <H className={s.plan}>{p.name}{p.id === "pro" && <span className={s.pill}>Use your own AI key</span>}</H>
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
        <Point name="check" ink="green">Every feature, no monthly limits</Point>
        <Point name="send" ink="orange">All {PLATFORMS.length} channels, with your own API keys</Point>
        <Point name="write" ink="violet">Your own AI key</Point>
        <Point name="code" ink="blue">Open source under AGPL-3.0</Point>
      </ul>
      <a className={s.b} href={`${REPO}#try-it-on-your-computer`}>Get the code</a>
    </div>
  </div>
);
