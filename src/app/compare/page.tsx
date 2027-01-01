import { GROUPS, RIVALS } from "@/core/rivals";
import { byHand } from "@/core/access";
import { pageMetadata } from "@/core/site";
import { Rivals } from "@/ui/rivals";
import { Part, Site } from "@/ui/site";
import s from "@/ui/site.module.css";

export const metadata = pageMetadata("/compare");

export default function Page() {
  return (
    <Site at="/compare" title="How WePosted compares" intro="Pick what you use now, or what you’re thinking of using. Each page says where WePosted is better, and where it isn’t." end={{ title: "See for yourself", text: "Add your website and read the strategy it drafts before you connect anything." }}>
      {(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((g, i) => (
        <section key={g} className={i ? s.part : `${s.part} ${s.near}`} id={g}><h2 className={s.sub}>{GROUPS[g]}</h2><Rivals list={RIVALS.filter((r) => r.group === g)} /></section>
      ))}
      <Part id="not-for-you" title="When to pick something else" items={[
        ["You need an inbox", "WePosted doesn’t show or answer comments and messages. Buffer, Metricool and Sendible do."],
        ["You need video or designed pictures", "WePosted makes simple pictures and no video. Predis.ai and Ocoya make visuals, and Canva is where many people design theirs."],
        ["You want a free hosted plan", "Ours is free only on your own server. Buffer, Publer, Metricool and Typefully have free plans they host."],
        ["You send clients reports", "WePosted shows results in the app and makes no reports. Metricool, SocialPilot and Sendible do."],
        ["You want to answer or message people automatically", "WePosted never does. Taplio and Hypefury offer it."],
        ["You need every network today", `Facebook must still approve our hosted version.${byHand() ? " We also add new accounts to it one by one for now." : ""} You can run your own copy now.`],
      ]} />
    </Site>
  );
}
