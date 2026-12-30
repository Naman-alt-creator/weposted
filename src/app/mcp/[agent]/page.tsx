import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { agent, agentPath, AGENTS, AGENTS_CHECKED, type Agent } from "@/core/ai-agents";
import { pageMetadata, REPO } from "@/core/site";
import { AgentCards, AgentLogo } from "@/ui/agent-logo";
import { Steps } from "@/ui/mcp";
import m from "@/ui/mcp.module.css";
import { Ours } from "@/ui/rivals";
import { Part, Site } from "@/ui/site";
import s from "@/ui/site.module.css";

type Props = { params: Promise<{ agent: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => AGENTS.map((a) => ({ agent: a.id }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = agent((await params).agent);
  return a ? pageMetadata(agentPath(a)) : {};
}
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(AGENTS_CHECKED));

export default async function Page({ params }: Props) {
  const a = agent((await params).agent);
  if (!a) notFound();
  return <AgentPage a={a} />;
}

export function AgentPage({ a }: { a: Agent }) {
  const near = [...AGENTS.filter((x) => x.group === a.group && x !== a), ...AGENTS.filter((x) => x.group !== a.group)], from = AGENTS.indexOf(a) % 6;
  return (
    <Site at={agentPath(a)} title={`Use WePosted in ${a.name}`} intro={a.intro} above={<div className={s.pair}><Ours size={56} /><AgentLogo a={a} size={56} /></div>}
      actions={<><a className={`${s.b} ${s.ink}`} href="#steps">See the steps</a>{a.open && <a className={s.b} href={a.open[1]} rel="noreferrer">{a.open[0]}</a>}</>}
      end={{ title: "Set up your brand first", text: "Add your website and WePosted drafts the strategy your agent will write from." }}>
      <section className={s.part} id="steps" data-plain>
        <div className={s.split}><div><h2 className={s.sub}>Connect {a.name}</h2><p className={s.fine} style={{ marginTop: 12 }}>Running your own copy of WePosted? Use its address instead of weposted.app.</p></div><div><Steps a={a} /></div></div>
      </section>
      <Part id="know" title="Good to know" items={[...a.know, ["What it can do", "Read your strategy, calendar and results, and write drafts for every channel you connected."], ["What stays with you", "Publishing is off until you allow it. Connecting channels, your plan and your team are never open to an agent."]]} />
      <div className={s.part} data-plain><p className={s.fine} style={{ marginTop: 0 }}>Written on {DAY} from {a.from.map(([title, href], i) => <span key={href}>{i ? " and " : ""}<a className={s.u} href={href} rel="nofollow">{title}</a></span>)}. We haven’t tried every agent ourselves. WePosted isn’t connected with {a.name}, whose name and logo belong to its owner. Something changed? <a className={s.u} href={`${REPO}/issues`}>Tell us</a> and we’ll fix it.</p></div>
      <section className={s.part} id="more"><h2 className={s.sub}>Other agents</h2><AgentCards list={[...near.slice(from), ...near.slice(0, from)].slice(0, 6)} /><p className={s.fine}><a className={s.u} href="/mcp">See all {AGENTS.length}</a></p></section>
    </Site>
  );
}
