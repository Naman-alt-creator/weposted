import { pageMetadata } from "@/core/site";
import { Icons, Part, Shot, Site } from "@/ui/site";
import s from "@/ui/site.module.css";

export const metadata = pageMetadata("/features");

export default function Page() {
  return (
    <Site at="/features" title="Social and organic marketing, from your website" intro="WePosted drafts your strategy, writes your posts and articles, and helps people find your site. Here is what each part does, and what it leaves to you." actions={<Icons size={32} />} end={{ title: "Start with your website", text: "You see the strategy it drafts before you connect anything." }}>
      <section className={s.part} id="start">
        <h2 className={s.h2}>How it works</h2>
        <ol className={`${s.grid} ${s.four}`}>
          <li><h3>Add your website</h3><p>That’s all it asks for. It reads up to five public pages to learn what you do, who it’s for and how you sound.</p></li>
          <li><h3>Approve a strategy</h3><p>It drafts who you’re for, what to be known for, your topics and your first post ideas. Nothing is written from it until you’ve changed what’s off and approved it.</p></li>
          <li><h3>Connect a channel</h3><p>You sign in on the platform’s own page, or paste a key where the platform works that way. One channel is enough to start.</p><Icons only={["linkedin","x","instagram","tiktok","facebook","reddit"]} size={24} /></li>
          <li><h3>Approve your week</h3><p>It writes the week’s posts, a version for each channel, and picks the times. After that it writes the next week every Friday, until you switch it off or leave a week unapproved.</p></li>
        </ol>
      </section>
      <Part id="jobs" title="The five jobs it takes on" items={[
        ["Research", "It reads your website to learn what you do and who it’s for. It also watches up to three competitors’ sites for new pages, and shows who AI answers name instead of you."],
        ["Strategy", "It drafts who to reach, what to be known for, your topics and your first ideas. You correct it and approve it."],
        ["Content", "Posts and threads for each channel, and articles for your own site."],
        ["Distribution", <>It adapts each post, publishes what you approve and tries again after a short outage. On Reddit you paste the post yourself. <a className={s.u} href="/platforms">See all the channels</a></>],
        ["Learning", "It reads the numbers each channel shares and leans toward what did better for you. On Pro it also learns from how you edit."],
      ]} />
      <Part id="for" title="Who it’s for" items={[
        ["SaaS founders", "You need search, articles, Reddit and social, and nobody has the job. Start with your website and approve what it drafts."],
        ["People building alone", "You make the product and answer the support mail too. It writes the week, and finds threads where people ask for what you made."],
        ["Small businesses", "You know your trade, and what to post is the hard part. It works that out from your website."],
        ["Marketing teams of one or two", "Several channels need several versions. It drafts them all, and you spend your time on the edits."],
        ["Agencies", "Each client gets a strategy, a voice and channels of their own, up to 10 brands. They approve posts from a link, without an account."],
      ]} />
      <Part id="writing" title="Writing for each channel" items={[
        ["An agent for every channel", "The LinkedIn agent knows LinkedIn’s limits, formats and what LinkedIn says about its own feed. The X agent knows X. You can give each one rules of its own."],
        ["Different versions, one post", "A LinkedIn post, an X thread and a newsletter don’t read alike, so each gets its own length, opening and ending."],
        ["It points out what you didn’t say", "Numbers, links, names or claims that aren’t in your original are flagged before you approve."],
        ["It learns from your edits", "Once you’ve changed and approved three posts, it looks for what your changes have in common. You can reword or remove anything it learned."],
        ["A picture to go with it", "Made from your post: an illustration, a photo or simple shapes, with no words in it. Say what should be different and it makes another."],
        ["Drafts save themselves", "Every post you start is kept in Drafts. Search them, or use an old post again as a new draft."],
        ["Ideas from your own work", "Paste release notes, or link a changelog or a public GitHub repository. Each idea shows the lines it came from."],
      ]}>
        <Shot step={0} alt="The post window in WePosted: the original post on the left, and its LinkedIn version on the right" caption="The real app, with our own launch post and test accounts" />
      </Part>
      <Part id="search" title="Getting found without ads" items={[
        ["An SEO agent for your site", <>It reads up to 50 of your pages every day and puts the two most important fixes first, many with a line to paste. It also shows the pages competitors add. <a className={s.u} href="/agent/seo">More about the SEO agent</a></>],
        ["An AEO agent for questions", <>It checks whether your own pages answer what people ask, quotes the sentence it found, and writes the short answers that are missing. <a className={s.u} href="/agent/aeo">More about the AEO agent</a></>],
        ["A GEO agent for AI answers", <>GEO is about being named when someone asks an AI. Every week it asks what your buyers would ask, scores how often you’re named, and writes two changes a day for your pages. <a className={s.u} href="/agent/geo">More about the GEO agent</a></>],
        ["A Writer agent for articles", <>It writes articles that each answer one search, as often as every day, with links to your pages and a picture. It points out claims your pages don’t back up. <a className={s.u} href="/agent/writer">More about the Writer agent</a></>],
        ["A Coding agent for the fixes", <>If your site’s code is on GitHub, it fixes what the others found and opens one pull request. Nothing changes until you merge it. <a className={s.u} href="/agent/code">More about the Coding agent</a></>],
        ["An article becomes posts", "One button starts a post about it, and each channel’s agent writes its own version, for you to approve."],
        ["A Reddit agent that finds threads", <>It finds people asking for what you do and drafts an honest reply. You post it from your own account. <a className={s.u} href="/agent/reddit">More about the Reddit agent</a></>],
        ["Your numbers from Google", "Connect Search Console and Analytics, read only. You see your clicks, average positions and visits, and the searches you nearly rank for. It can’t tell you how many people search for something."],
      ]} />
      <Part id="approving" title="You have the last word" items={[
        ["Every post waits for a yes", "Nothing goes out until a person approves it. You can approve one post or a whole week."],
        ["Clients can approve without an account", "Send a link. They see each post as it will look and approve it or ask for changes. If the text changes later, their approval no longer counts."],
        ["Several accounts on one platform", "Connect two X accounts, say, and add a version of the post for each. A planned week writes for the account you connected first."],
        ["Several brands", "Each has its own strategy, voice, channels and posts. Teammates join with a link."],
      ]} />
      <Part id="publishing" title="After you approve a post" items={[
        ["Set a time, use the queue, or post now", "One calendar shows everything. Until its time comes, any version can be edited, moved or taken off."],
        ["Each version goes out on its own", "If X is down, LinkedIn still goes out on time."],
        ["Three more tries, never two posts", "A short outage gets up to three more tries. When a platform doesn’t confirm a post, WePosted stops and asks you to look, so nothing goes out twice."],
        ["Reddit needs your hand", <>Reddit approves apps one by one, so WePosted writes the post and you paste it. <a className={s.u} href="/platforms">See every channel</a>.</>],
      ]}>
        <Shot step={7} alt="The calendar in WePosted, with the launch post approved for four channels" caption="The calendar after the launch post was approved for four channels" />
      </Part>
      <Part id="results" title="What came of it" items={[
        ["Numbers from the platforms themselves", "Views, likes, comments, shares and followers, wherever a platform shares them. Where it doesn’t, the page says so instead of showing a zero."],
        ["Your posts against your own average", "Once enough posts have numbers, it leans toward the topics and times that did better for you. Until then it says there isn’t enough to go on."],
        ["A summary every Monday", "What went out, how it did next to the week before, and what didn’t go out. It’s in the app, not by email."],
      ]} />
      <Part id="not" title="What it doesn’t do" items={[
        ["Answer comments or send messages", "Those conversations stay yours."],
        ["Run ads, find leads or keep a contact list", "It looks after your posts and whether people can find your site, and stops there."],
        ["Film your videos", "You add your own. It makes pictures but no video, and it checks that every file fits the platform."],
      ]} />
    </Site>
  );
}
