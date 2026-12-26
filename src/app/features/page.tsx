import { pageMetadata } from "@/core/site";
import { Icons, Part, Shot, Site } from "@/ui/site";
import s from "@/ui/site.module.css";

export const metadata = pageMetadata("/features");

export default function Page() {
  return (
    <Site at="/features" title="From one link to a week of posts" intro="WePosted drafts your strategy, writes for each channel and publishes what you approve. Here is what each part does, and what it leaves to you." actions={<Icons size={32} />} end={{ title: "Start with your link", text: "You see the strategy it drafts before you connect anything." }}>
      <section className={s.part} id="start">
        <h2 className={s.h2}>How it works</h2>
        <ol className={`${s.grid} ${s.four}`}>
          <li><h3>Paste a link</h3><p>Your website, a public profile, a GitHub page or a blog, up to three at once. It reads up to five public pages of a website. A few lines about what you do work too.</p></li>
          <li><h3>Approve a strategy</h3><p>It drafts who you’re for, what to be known for, your topics and your first post ideas. Nothing is written from it until you’ve changed what’s off and approved it.</p></li>
          <li><h3>Connect a channel</h3><p>You sign in on the platform’s own page, or paste a key where the platform works that way. One channel is enough to start.</p><Icons only={["linkedin","x","instagram","threads","tiktok","youtube"]} size={24} /></li>
          <li><h3>Approve your week</h3><p>It writes the week’s posts, a version for each channel, and picks the times. After that it writes the next week every Friday, until you switch it off or leave a week unapproved.</p></li>
        </ol>
      </section>
      <Part id="writing" title="Writing for each channel" items={[
        ["An agent for every channel", "The LinkedIn agent knows LinkedIn’s limits, formats and what LinkedIn says about its own feed. The X agent knows X. You can give each one rules of its own."],
        ["Different versions, one post", "A LinkedIn post, an X thread and a newsletter don’t read alike, so each gets its own length, opening and ending."],
        ["It points out what you didn’t say", "Numbers, links, names or claims that aren’t in your original are flagged before you approve."],
        ["It learns from your edits", "Once you’ve changed and approved three posts, it looks for what your changes have in common. You can reword or remove anything it learned."],
        ["Drafts save themselves", "Every post you start is kept in Drafts. Search them, or use an old post again as a new draft."],
        ["Ideas from your own work", "Paste release notes, or link a changelog or a public GitHub repository. Each idea shows the lines it came from."],
      ]}>
        <Shot step={0} alt="The post window in WePosted: the original post on the left, and its LinkedIn version on the right" caption="The real app, with our own launch post and test accounts" />
      </Part>
      <Part id="approving" title="You have the last word" items={[
        ["Every post waits for a yes", "Nothing goes out until a person approves it. You can approve one post or a whole week."],
        ["Clients can approve without an account", "Send a link. They see each post as it will look and approve it or ask for changes. If the text changes later, their approval no longer counts."],
        ["Several accounts on one platform", "Connect two X accounts, say, and add a version of the post for each. A planned week writes for the account you connected first."],
        ["Several brands", "Each has its own strategy, voice, channels and posts. Teammates join with a link."],
      ]} />
      <Part id="publishing" title="After you press Schedule" items={[
        ["Set a time, use the queue, or post now", "One calendar shows everything. Until its time comes, any version can be edited, moved or taken off."],
        ["Each version goes out on its own", "If X is down, LinkedIn still goes out on time."],
        ["Three more tries, never two posts", "A short outage gets up to three more tries. When a platform doesn’t confirm a post, WePosted stops and asks you to look, so nothing goes out twice."],
        ["Some channels need your hand", <>Medium, Reddit and a few others don’t let apps post. WePosted writes the post, and you paste it. <a className={s.u} href="/platforms">See which ones</a>.</>],
      ]}>
        <Shot step={8} alt="The calendar in WePosted, with the launch post scheduled on five channels" caption="The calendar after the launch post was scheduled on five channels" />
      </Part>
      <Part id="results" title="What came of it" items={[
        ["Numbers from the platforms themselves", "Views, likes, comments, shares and followers, wherever a platform shares them. Where it doesn’t, the page says so instead of showing a zero."],
        ["Your posts against your own average", "Once enough posts have numbers, it leans toward the topics and times that did better for you. Until then it says there isn’t enough to go on."],
        ["A summary every Monday", "What went out, how it did next to the week before, and what didn’t go out. It’s in the app, not by email."],
      ]} />
      <Part id="not" title="What it doesn’t do" items={[
        ["Answer comments or send messages", "Those conversations stay yours."],
        ["Run ads, find leads or keep a contact list", "WePosted does social media posts and nothing else."],
        ["Draw your pictures", "You add your own images and videos, and it checks they fit each platform."],
      ]} />
    </Site>
  );
}
