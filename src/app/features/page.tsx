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
          <li><h3>Add your website</h3><p>WePosted starts reading it at once. Two short questions follow: what your marketing should do, and what you’d like to post. You can skip both.</p></li>
          <li><h3>Read your strategy</h3><p>Who to win first, what to tell them, what makes them hesitate and what to do in the first four weeks. Every agent works from these files, so change what’s off.</p></li>
          <li><h3>Connect a channel</h3><p>You sign in on the platform’s own page, or paste a key where the platform works that way. One channel is enough to start.</p><Icons size={24} /></li>
          <li><h3>Approve what goes out</h3><p>Posts, articles, Reddit replies and site fixes land in the Agents Feed, with new drafts every day. Approve, edit or skip each one. If five posts wait for you, it stops writing more.</p></li>
        </ol>
        <Shot step={2} alt="The home page in WePosted: the company’s documents, the site’s score and a chat beside them" caption="The real app, reading our own website. The drafts and numbers in these pictures are examples" />
      </section>
      <Part id="jobs" title="The five jobs it takes on" items={[
        ["Research", "It reads your website to learn what you do and who it’s for. It also watches your competitors’ sites for new pages, and shows who AI answers name instead of you."],
        ["Strategy", "It writes who to reach, how to sound, who you’re compared with, what to do first and what to post about. You can change every line."],
        ["Content", "Posts and threads for each channel, and articles for your own site."],
        ["Distribution", <>It adapts each post, publishes what you approve and tries again after a short outage. On Reddit and Product Hunt you paste the post yourself. <a className={s.u} href="/platforms">See all the channels</a></>],
        ["Learning", "It reads the numbers each channel shares and leans toward what did better for you. On Pro it also learns from how you edit."],
      ]} />
      <Part id="for" title="Who it’s for" items={[
        ["SaaS founders", "You need search, articles, Reddit and social, and nobody has the job. Start with your website and approve what it drafts."],
        ["People building alone", "You make the product and answer the support mail too. It writes the week, and finds threads where people ask for what you made."],
        ["Small businesses", "You know your trade, and what to post is the hard part. It works that out from your website."],
        ["Marketing teams of one or two", "Several channels need several versions. It drafts them all, and you spend your time on the edits."],
      ]} />
      <Part id="writing" title="Writing for each channel" items={[
        ["Posts that help first", "Most ideas start from a question your readers have, and about one in five is about your product. Each shows its advice on an example. An editor sets weak drafts aside, with the reason."],
        ["An agent for every channel", "The LinkedIn agent knows LinkedIn’s limits, formats and what LinkedIn says about its own feed. The X agent knows X. You can give each one rules of its own."],
        ["Different versions, one post", "A LinkedIn post, an X thread and a newsletter don’t read alike, so each gets its own length, opening and ending."],
        ["It points out what you didn’t say", "Numbers, links, names or claims that aren’t in your original are flagged before you approve."],
        ["It learns from your edits", "Once you’ve changed and approved three posts, it looks for what your changes have in common. You can reword or remove anything it learned."],
        ["A picture to go with it", "Made from your post: an illustration, a photo or simple shapes, with no words in it. Say what should be different and it makes another."],
        ["Drafts save themselves", "Every post you start is kept in Drafts. Search them, or use an old post again as a new draft."],
        ["Ideas from your own work", "Paste release notes, or link a changelog or a public GitHub repository. Each idea shows the lines it came from. On Pro, a new release on GitHub becomes a post by itself, ready for you to read."],
      ]}>
        <Shot step={6} alt="The post window in WePosted: the original post on the left, and its LinkedIn version on the right" caption="Our own launch post, with its LinkedIn version beside it" />
      </Part>
      <Part id="search" title="Getting found without ads" items={[
        ["An SEO agent for your site", <>It reads your pages every day, up to 50 on Starter and 200 on Pro, and puts the two most important fixes first, many with a line to paste. It also shows the pages competitors add. <a className={s.u} href="/agent/seo">More about the SEO agent</a></>],
        ["Answers on your own pages", "The SEO agent also checks whether your pages answer what people ask, quotes the sentence it found, and writes the short answers that are missing."],
        ["A GEO agent for AI answers", <>GEO is about being named when someone asks an AI. Twice a month it asks what your buyers would ask, scores how often you’re named, and writes two changes a day for your pages. <a className={s.u} href="/agent/geo">More about the GEO agent</a></>],
        ["A Writer agent for articles", <>It writes articles that each answer one search, up to once a day by itself, with links to your pages and a picture. It points out claims your pages don’t back up. On Pro it also writes a new version of a page that loses clicks in Google. <a className={s.u} href="/agent/writer">More about the Writer agent</a></>],
        ["A Coding agent for the fixes", <>If your site’s code is on GitHub, it fixes what the others found and opens one pull request. Nothing changes until you merge it. <a className={s.u} href="/agent/code">More about the Coding agent</a></>],
        ["An article becomes posts", "One button starts a post about it, and each channel’s agent writes its own version, for you to approve."],
        ["A Reddit agent that finds threads", <>It finds people asking for what you do and drafts an honest reply. You post it from your own account. <a className={s.u} href="/agent/reddit">More about the Reddit agent</a></>],
        ["Your numbers from Google", "Connect Search Console and Analytics, read only. You see your clicks, average positions and visits, and the searches you nearly rank for. It can’t tell you how many people search for something."],
      ]}>
        <Shot step={5} alt="The site audit in WePosted: a score, what to fix, and how the site looks to search engines" caption="The site audit of weposted.app" />
      </Part>
      <Part id="approving" title="You have the last word" items={[
        ["Every post waits for a yes", "Nothing goes out until a person approves it. You can approve one post or a whole week."],
        ["One brand, one account on each channel", "WePosted works for one person and one brand. Each channel has one account and one agent, so it always writes in the same voice."],
      ]} />
      <Part id="publishing" title="After you approve a post" items={[
        ["Set a time, take the next free one, or post now", "One calendar shows everything. Until its time comes, any version can be edited, moved or taken off."],
        ["Each version goes out on its own", "If X is down, LinkedIn still goes out on time."],
        ["Three more tries, never two posts", "A short outage gets up to three more tries. When a platform doesn’t confirm a post, WePosted stops and asks you to look, so nothing goes out twice."],
        ["Two channels need your hand", <>Reddit approves apps one by one, and Product Hunt lets no app post. WePosted writes the post and you paste it. <a className={s.u} href="/platforms">See every channel</a>.</>],
      ]}>
        <Shot step={9} alt="The calendar in WePosted, with the launch post approved for four channels" caption="The calendar after the launch post was approved for four channels" />
      </Part>
      <Part id="chat" title="Ask about any of it" items={[
        ["It knows your work", "The chat sits beside every page. Ask what needs you today, how the last posts did or what to post next week."],
        ["Talk with one agent", "Type @ and pick one. The LinkedIn agent answers for LinkedIn, with the rules you gave it."],
        ["Give it your notes", "Add a text file, like notes from a customer call, and ask for a post. What it writes becomes a draft only when you say so."],
      ]}>
        <Shot step={10} alt="The chat in WePosted answering the question: what needs me today?" caption="The chat, beside the page you’re on" />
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
