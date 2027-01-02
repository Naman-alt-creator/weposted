import { pageMetadata } from "@/core/site";
import { toolPath, TOOLS } from "@/core/tools";
import { Part, Site } from "@/ui/site";
import s from "@/ui/site.module.css";
import { ToolTile } from "@/ui/tools";

export const metadata = pageMetadata("/tools");

export default function Page() {
  return (
    <Site at="/tools" title="Free tools for social and organic marketing" intro="Nine small tools for the jobs around a post or a page. No account and no email address needed." end={{ title: "Social and organic marketing, done for you", text: "These tools do one job each. WePosted writes the posts and articles and checks your site, and you approve what goes out." }}>
      <section className={`${s.part} ${s.near}`} id="all" data-plain><h2 className={s.sub}>All tools</h2>
        <ul className={s.rivals}>{TOOLS.map((t) => <li key={t.id}><a href={toolPath(t)}><ToolTile tool={t} /><span><b>{t.name}</b><small>{t.line}</small></span></a></li>)}</ul></section>
      <Part id="private" title="What happens to what you type" items={[
        ["Most of it never leaves your browser", "The links, posts, numbers and code are made on your own screen. Nothing is sent to us."],
        ["Three tools open a page for you", "The Open Graph, robots.txt and llms.txt tools ask our server to open the address you give. It reads the page once and keeps neither the address nor the page."],
        ["No AI in them", "They follow fixed rules, so the same input gives the same answer. That is also why they can stay free."],
      ]} />
    </Site>
  );
}
