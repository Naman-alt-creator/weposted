import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageMetadata, SITE } from "@/core/site";
import { tool, toolPath, TOOLS, type Tool } from "@/core/tools";
import { PLATFORMS } from "@/platforms";
import { Faq, faqData } from "@/ui/faq";
import { Part, Site } from "@/ui/site";
import s from "@/ui/site.module.css";
import { ToolTile, WORKS } from "@/ui/tools";
import u from "@/ui/tools/tools.module.css";

type Props = { params: Promise<{ tool: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => TOOLS.map((t) => ({ tool: t.id }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = tool((await params).tool);
  return t ? pageMetadata(toolPath(t)) : {};
}
export default async function Page({ params }: Props) {
  const t = tool((await params).tool);
  if (!t) notFound();
  return <ToolPage t={t} />;
}

const First = ({ name }: { name: string }) => { const p = PLATFORMS.find((x) => x.name === name); return p ? <span className={s.chan}><img src={`/platforms/${p.id}.svg`} width={24} height={24} alt="" />{name}</span> : name; };

export function ToolPage({ t }: { t: Tool }) {
  return (
    <Site at={toolPath(t)} title={t.h1} intro={t.intro} above={<div className={s.pair}><ToolTile tool={t} /></div>} data={faqData(`${SITE}${toolPath(t)}#questions`, t.asks)} end={{ title: "Social and organic marketing, done for you", text: t.end }}>
      <section className={`${s.part} ${u.soon}`} id="tool" aria-label={t.name}>{WORKS[t.id]}</section>
      {t.table && <section className={s.part} id="table"><h2 className={s.h2}>{t.table.title}</h2>
        <table><thead><tr>{t.table.head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{t.table.rows.map(([first, ...rest]) => <tr key={first}><th scope="row"><First name={first} /></th>{rest.map((c, i) => <td key={i} data-label={t.table!.head[i + 1]} data-plain>{c}</td>)}</tr>)}</tbody></table>
        {t.table.note && <p className={s.fine}>{t.table.note}</p>}</section>}
      <Part id="know" title={t.know.title} items={t.know.items} />
      <section className={s.part} id="questions"><h2 className={s.h2}>Questions</h2><Faq list={t.asks} />
        {t.from.length > 0 && <p className={s.fine}>Where this comes from: {t.from.map(([name, href], i) => <span key={href}>{i > 0 && ", "}<a className={s.u} href={href}>{name}</a></span>)}.</p>}</section>
      <section className={s.part} id="more" data-plain><h2 className={s.sub}>Other free tools</h2>
        <ul className={s.rivals}>{TOOLS.filter((x) => x !== t).map((x) => <li key={x.id}><a href={toolPath(x)}><ToolTile tool={x} /><span><b>{x.name}</b><small>{x.line}</small></span></a></li>)}<li><a href="/blog"><ToolTile tool={{ icon: ["file", "pink"] }} /><span><b>From the blog</b><small>How to choose, write and place posts</small></span></a></li></ul></section>
    </Site>
  );
}
