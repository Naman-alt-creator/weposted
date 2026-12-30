import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OUR_AGENTS, ourAgent, ourPath, type OurAgent } from "@/core/our-agents";
import { PLANS } from "@/core/plans";
import { pageMetadata, SITE } from "@/core/site";
import { PLATFORMS } from "@/platforms";
import { AgentExample } from "@/ui/agent-example";
import { Faq, faqData } from "@/ui/faq";
import { Icon } from "@/ui/icons";
import { Part, Site } from "@/ui/site";
import s from "@/ui/site.module.css";

type Props = { params: Promise<{ agent: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => OUR_AGENTS.map((a) => ({ agent: a.id }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = ourAgent((await params).agent);
  return a ? pageMetadata(ourPath(a)) : {};
}
export default async function Page({ params }: Props) {
  const a = ourAgent((await params).agent);
  if (!a) notFound();
  return <OurAgentPage a={a} />;
}

const Tile = ({ a, size }: { a: OurAgent; size: number }) => (a.channel ? <img src={`/platforms/${a.channel}.svg`} width={size} height={size} alt="" /> : <span className={`${s.logo} ${s.ours}`} style={{ width: size, height: size }}><Icon name={a.icon!} /></span>);

export function OurAgentPage({ a }: { a: OurAgent }) {
  const [label, of] = a.plan;
  return (
    <Site at={ourPath(a)} title={a.h1} intro={a.intro} above={<div className={s.pair}><Tile a={a} size={56} /></div>} data={faqData(`${SITE}${ourPath(a)}#questions`, a.asks)}
      actions={<><a className={`${s.b} ${s.ink}`} href="/signin">Get started</a><a className={s.b} href="#plans">What each plan includes</a></>} end={a.end}>
      <section className={s.part} id="how"><h2 className={s.h2}>How it works</h2><ol className={`${s.grid} ${s.three}`}>{a.steps.map(([name, text]) => <li key={name}><h3>{name}</h3><p>{text}</p></li>)}</ol></section>
      <AgentExample id={a.id} />
      <Part id="does" title="What it does" items={a.does} />
      <Part id="limits" title="What to know first" items={a.keeps} />
      <section className={s.part} id="plans"><h2 className={s.h2}>What each plan includes</h2>
        <table><thead><tr><th scope="col">Plan</th><th scope="col">{label}</th><th scope="col">Price</th></tr></thead>
          <tbody>{PLANS.map((p) => <tr key={p.id}><th scope="row">{p.name}</th><td data-label={label}>{of(p)}</td><td data-label="Price">${p.price / 100} a month</td></tr>)}<tr><th scope="row">Self-hosted</th><td data-label={label}>{a.id === "seo" ? "Up to 50" : "No limit, with your own keys"}</td><td data-label="Price">$0</td></tr></tbody></table>
        <p className={s.fine}>Every plan has all the agents. <a className={s.u} href="/pricing">Compare the plans</a>.</p></section>
      <section className={s.part} id="questions"><h2 className={s.h2}>Questions</h2><Faq list={a.asks} /></section>
      <section className={s.part} id="more" data-plain><h2 className={s.sub}>Other agents</h2>
        <ul className={s.rivals}>{OUR_AGENTS.filter((x) => x !== a).map((x) => <li key={x.id}><a href={ourPath(x)}><Tile a={x} size={40} /><span><b>{x.name}</b><small>{x.line}</small></span></a></li>)}<li><a href="/platforms"><img src="/platforms/instagram.svg" width={40} height={40} alt="" /><span><b>All {PLATFORMS.length} channels</b><small>Each has its own agent</small></span></a></li></ul></section>
    </Site>
  );
}
