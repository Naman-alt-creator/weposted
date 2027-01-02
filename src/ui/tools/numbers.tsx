"use client";
// The tools for results: campaign links and the engagement rate.
import { useState } from "react";
import { address, channelGroup, engagement, percent, utmLink, type Counts, type Utm } from "@/core/tool-work";
import { Check, CopyButton, Field, Out, Tool } from "./parts";
import type { Limit } from "./writing";
import t from "./tools.module.css";

export function UtmBuilder({ channels }: { channels: Limit[] }) {
  const [page, setPage] = useState(""), [utm, setUtm] = useState<Utm>({ source: "", medium: "social", campaign: "" }), [tidied, setTidied] = useState(true), [more, setMore] = useState(false);
  const set = (key: keyof Utm) => (v: string) => setUtm((u) => ({ ...u, [key]: v }));
  const url = address(page), wrong = page.trim() && !url ? "That doesn’t look like a web address. Try one like example.com/pricing." : undefined;
  const link = utm.source?.trim() ? utmLink(page, utm, tidied) ?? "" : "", group = channelGroup(utm);
  return (
    <Tool>
      <div>
        <Field label="The page you share" value={page} onChange={setPage} type="url" placeholder="example.com/pricing" error={wrong} max={2000} />
        <Field label="Campaign" value={utm.campaign ?? ""} onChange={set("campaign")} placeholder="spring_launch" hint="Why you share it. Use the same name on every channel." max={200} />
        <div className={t.two}><Field label="Medium" value={utm.medium ?? ""} onChange={set("medium")} placeholder="social" hint={group ? `Analytics counts this as ${group}.` : "Such as social or email."} max={200} /><Field label="Source" value={utm.source ?? ""} onChange={set("source")} placeholder="newsletter" hint="Leave it empty for a link per channel." max={200} /></div>
        {more && <><div className={t.two}><Field label="Content" value={utm.content ?? ""} onChange={set("content")} placeholder="first_comment" max={200} /><Field label="Term" value={utm.term ?? ""} onChange={set("term")} placeholder="project_planner" max={200} /></div><Field label="Campaign ID" value={utm.id ?? ""} onChange={set("id")} placeholder="2027_01" max={200} /></>}
        <div className={t.row}><Check on={tidied} set={setTidied}>Small letters, and _ for spaces</Check><Check on={more} set={setMore}>More tags</Check></div>
      </div>
      <div>
        {utm.source?.trim() ? <Out title="Your link" text={link} empty="Type the page you share to see its link." /> : (
          <><div className={t.head}><h2>One link per channel</h2></div>
            <ul className={t.lines}>{channels.map((c) => {
              const made = utmLink(page || "https://example.com/", { ...utm, source: c.id }, tidied);
              return <li key={c.id}><img src={`/platforms/${c.id}.svg`} width={24} height={24} alt="" /><span><b>{c.name}</b><code>{made ?? "Check the address first."}</code></span>{made && url ? <CopyButton small text={made} label={`Copy the ${c.name} link`} /> : <span />}</li>;
            })}</ul></>)}
      </div>
    </Tool>
  );
}

const ASKS: [keyof Counts, string, string][] = [["reactions", "Reactions or likes", "48"], ["comments", "Comments", "12"], ["shares", "Shares or reposts", "6"], ["saves", "Saves", "0"], ["followers", "Followers", "1200"], ["views", "Views or impressions", "2400"], ["posts", "Posts counted", "1"]];
const number = (x: string) => Number(x.replace(/[,\s]/g, "")) || 0;
export function EngagementCalculator() {
  const [raw, setRaw] = useState<Partial<Record<keyof Counts, string>>>({});
  const some = Object.values(raw).some((v) => v?.trim()), at = (k: keyof Counts, example: string) => number(some ? raw[k] ?? "" : example);
  const counts = Object.fromEntries(ASKS.map(([k, , example]) => [k, at(k, example)])) as Counts, r = engagement(counts), show = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
  return (
    <Tool>
      <div><div className={t.two}>{ASKS.map(([k, label, example]) => { const v = raw[k] ?? ""; return <Field key={k} label={label} value={v} onChange={(x) => setRaw((o) => ({ ...o, [k]: x }))} type="number" placeholder={example} max={15} error={v.trim() && !/^\d[\d,\s]*$/.test(v.trim()) ? "Use a whole number." : undefined} />; })}</div>
        <p className={t.hint}>Counting several posts? Add their numbers up and say how many there were.</p></div>
      <div aria-live="polite">
        <div className={t.head}><h2>{some ? "Your engagement rate" : "An example"}</h2></div>
        <div className={t.score}><div><b>{r.byFollowers === null ? "–" : percent(r.byFollowers)}</b><span>{r.byFollowers === null ? "Add your followers" : "of your followers, per post"}</span></div><div><b>{r.byViews === null ? "–" : percent(r.byViews)}</b><span>{r.byViews === null ? "Add the views" : "of the views"}</span></div></div>
        <pre className={t.out}>{[`${show(counts.reactions)} + ${show(counts.comments)} + ${show(counts.shares)} + ${show(counts.saves)} = ${show(r.all)} engagements`, ...(r.byFollowers === null ? [] : [`${show(r.all)} ÷ ${show(Math.max(1, counts.posts))} ÷ ${show(counts.followers)} × 100 = ${percent(r.byFollowers)}`]), ...(r.byViews === null ? [] : [`${show(r.all)} ÷ ${show(counts.views)} × 100 = ${percent(r.byViews)}`])].join("\n")}</pre>
      </div>
    </Tool>
  );
}
