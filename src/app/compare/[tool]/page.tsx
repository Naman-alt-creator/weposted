import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CHECKED, OURS, pathOf, rival, RIVALS, versus, type Rival } from "@/core/rivals";
import { pageMetadata, REPO } from "@/core/site";
import { Logo, Ours, Rivals } from "@/ui/rivals";
import { Part, Site } from "@/ui/site";
import s from "@/ui/site.module.css";

type Props = { params: Promise<{ tool: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => RIVALS.map((r) => ({ tool: r.id }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = rival((await params).tool);
  return r ? pageMetadata(pathOf(r)) : {};
}

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(CHECKED));

export default async function Page({ params }: Props) {
  const r = rival((await params).tool);
  if (!r) notFound();
  return <Comparison r={r} />;
}

export function Comparison({ r }: { r: Rival }) {
  const none = r.id === "not-posting", name = r.group === "people" ? r.name.toLowerCase() : r.name;
  const near = RIVALS.filter((x) => x.group === r.group && x !== r), others = [...near, ...RIVALS.filter((x) => x.group !== r.group && !near.includes(x))].slice(0, 6);
  return (
    <Site at={pathOf(r)} title={versus(r)} intro={r.intro} above={<div className={s.pair}><Ours size={56} /><Logo r={r} size={56} /></div>} end={{ title: "Try it with your own link", text: "You see the strategy WePosted drafts before you connect anything." }}>
      <div className={`${s.part} ${s.near}`}>
        <dl className={`${s.grid} ${s.pick}`}>
          <div><dt><Ours size={24} />{none ? "Start posting if" : "Choose WePosted if"}</dt><dd>{r.pickUs}</dd></div>
          <div><dt><Logo r={r} size={24} />{none ? "Don’t post if" : `Choose ${name} if`}</dt><dd>{r.pickThem}</dd></div>
        </dl>
      </div>
      <section className={s.part} id="table">
        <h2 className={s.h2}>Side by side</h2>
        <table className={s.versus}>
          <thead><tr><th scope="col">What you get</th><th scope="col"><span className={s.chan}><Ours size={24} />WePosted</span></th><th scope="col"><span className={s.chan}><Logo r={r} size={24} />{r.name}</span></th></tr></thead>
          <tbody>{(Object.keys(OURS) as (keyof typeof OURS)[]).filter((k) => r.rows[k]).map((k) => <tr key={k}><th scope="row">{k}</th><td data-label="WePosted">{OURS[k]}</td><td data-label={r.name}>{r.rows[k]}</td></tr>)}</tbody>
        </table>
        <p className={s.fine}>WePosted is new. Sign-in to the version we host isn’t open to everyone yet, and <a className={s.u} href="/platforms#ready">some networks</a> must still approve it. You can <a className={s.u} href="/open-source">run your own copy</a> today.</p>
      </section>
      <Part id="weposted" title={none ? "Why it can be worth it" : "Where WePosted is better"} items={r.us} />
      <Part id="them" title={none ? "When not posting is right" : `Where ${name} is better`} items={r.them} />
      {!none && <div className={s.part} data-plain>
        <p className={s.fine} style={{ marginTop: 0 }}>{r.note ?? <>Checked on {DAY}, from {r.from.map(([title, href], i) => <span key={href}>{i ? (i === r.from.length - 1 ? " and " : ", ") : ""}<a className={s.u} href={href} rel="nofollow">{title}</a></span>)}. Prices in US dollars unless shown otherwise, and they can change.</>} {r.group !== "people" && <>WePosted isn’t connected with {r.name}, whose name and logo belong to its owner.</>} Something wrong here? <a className={s.u} href={`${REPO}/issues`}>Tell us</a> and we’ll fix it.</p>
      </div>}
      <section className={s.part} id="more"><h2 className={s.sub}>More comparisons</h2><Rivals list={others} /><p className={s.fine}><a className={s.u} href="/compare">See all {RIVALS.length}</a></p></section>
    </Site>
  );
}
