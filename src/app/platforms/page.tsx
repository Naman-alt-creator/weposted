import { pageMetadata, REPO } from "@/core/site";
import { MAIN_IDS, PLATFORMS } from "@/platforms";
import type { Platform } from "@/platforms/types";
import { Site } from "@/ui/site";
import s from "@/ui/site.module.css";

export const metadata = pageMetadata("/platforms");

const GROUPS: [string, string, Platform[]][] = [["main", "Main channels", PLATFORMS.slice(0, MAIN_IDS.length)], ["more", `${PLATFORMS.length - MAIN_IDS.length} more channels`, PLATFORMS.slice(MAIN_IDS.length)]];
const longest = (p: Platform) => {
  const n = p.maxText.toLocaleString("en-US");
  if (p.formats.some((f) => f.body === "thread")) return `${n} per post, or a thread`;
  return `${n} ${p.measure("é") === 2 ? "bytes" : "characters"}`;
};
const needs = (p: Platform) => (p.publishing === "assisted" ? "It doesn’t let most apps post" : p.connect.type === "oauth" ? `You sign in to ${p.name}` : `You enter: ${p.connect.fields.map((f) => f.label).join(", ")}`);
const numbers = (p: Platform) => (p.metrics.length ? p.metrics.join(", ").replace(/^./, (c) => c.toUpperCase()) : "Not shared");
const Name = ({ p }: { p: Platform }) => <span className={s.chan}><img src={`/platforms/${p.id}.svg`} width={24} height={24} alt="" />{p.name}</span>;

/** One thing per platform that the platform says itself, with where it says so. */
const SAID = PLATFORMS.flatMap((p) => { const a = p.advice?.find((x) => x.from); return a ? [{ p, text: a.text, from: a.from! }] : []; });

export default function Page() {
  return (
    <Site at="/platforms" title={`${PLATFORMS.length} platforms, each with its own rules`} intro="How long a post can be, what you can send, how you connect it and which numbers come back. WePosted checks the limits before anything is scheduled." end={{ title: "One channel is enough to start", text: "Add the others when you need them." }}>
      {GROUPS.map(([id, name, list], i) => (
        <section key={id} id={id} className={i ? s.part : `${s.part} ${s.near}`}>
          <h2 className={s.sub}>{name}</h2>
          <table>
            <thead><tr><th scope="col">Platform</th><th scope="col">Longest post</th><th scope="col">How it goes out</th><th scope="col">Numbers you get back</th></tr></thead>
            <tbody>{list.map((p) => (
              <tr key={p.id} id={p.id}>
                <th scope="row"><Name p={p} /></th>
                <td data-label="Longest post">{longest(p)}<small>{p.formats.map((f) => f.name).join(", ")}</small></td>
                <td data-label="How it goes out">{p.publishing === "assisted" ? "You paste it" : "WePosted posts it"}<small>{needs(p)}</small></td>
                <td data-label="Numbers">{numbers(p)}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      ))}
      <section className={s.part} id="ready">
        <h2 className={s.h2}>What you can connect today</h2>
        <dl className={s.grid}>
          <div><dt>On your own server</dt><dd>All of them. Networks where you sign in need an app of your own with that network, and some review it first. The <a className={s.u} href={`${REPO}/blob/main/docs/CHANNELS.md`}>channel guide</a> says what each one asks for.</dd></div>
          <div><dt>On the hosted version</dt><dd>LinkedIn, X, Bluesky, Mastodon, and the channels that only need a key or an address, such as Telegram, Discord and Dev.to. The hosted app is still being set up, so sign-in isn’t open to everyone yet.</dd></div>
          <div><dt>Not on the hosted version yet</dt><dd>Threads, Instagram, TikTok and the other networks that must approve an app first.</dd></div>
          <div><dt>How well each one is tested</dt><dd>The 32 newest channels have only been tried against test servers so far, not with real accounts.</dd></div>
        </dl>
      </section>
      <section className={s.part} id="advice">
        <h2 className={s.h2}>What the agents know</h2>
        <p className={s.lede}>Each channel’s agent writes with that platform in mind. These points come from the platforms’ own pages.</p>
        <ul data-plain className={`${s.grid} ${s.know}`}>{SAID.map(({ p, text, from }) => <li key={p.id}><h3><Name p={p} /></h3><p>{text}</p><a className={s.u} href={from} aria-label={`Where this comes from: ${p.name}`}>{new URL(from).hostname.replace(/^www\./, "")}</a></li>)}</ul>
      </section>
    </Site>
  );
}
