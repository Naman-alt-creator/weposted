import { AGENTS, MCP_ADDRESS } from "@/core/ai-agents";
import { PLANS } from "@/core/plans";
import { breadcrumbs, pageMetadata, REPO, SITE } from "@/core/site";
import { End } from "@/ui/end";
import { Faq, faqData } from "@/ui/faq";
import { Icon, type IconName } from "@/ui/icons";
import { Address, ChatExample, Connect } from "@/ui/mcp";
import m from "@/ui/mcp.module.css";
import { Prices } from "@/ui/prices";
import { Frame } from "@/ui/site";
import s from "@/ui/site.module.css";

export const metadata = pageMetadata("/mcp");

const cheapest = Math.min(...PLANS.map((p) => p.price)) / 100;
/** Shown on the page and told to search engines, word for word the same. */
const QUESTIONS: [string, string][] = [
  ["What is the WePosted MCP server?", "It lets the AI you already use work in WePosted: read your strategy, write drafts for each channel and look at your results. MCP is the open standard that makes this possible. You don’t need to know anything about it."],
  ["Can my agent post without me?", "Only if you turn that on. When you connect an agent, publishing is off, so all it can do is leave drafts for you to approve. You can allow publishing for an agent you trust, and take it away again."],
  ["Which agents work with it?", `The ${AGENTS.length} on this page have a guide each. Any other agent that can connect to a remote MCP server should work as well: give it the address and sign in, or use a key.`],
  ["Have you tried every one of them?", "No. We follow the open standard and wrote the steps from each maker’s own guide. If one doesn’t work for you, tell us on GitHub."],
  ["Do I still need to open WePosted?", "To connect your channels, yes. That part never goes through an agent. After that you can plan and write in the chat, and open WePosted when there’s something to approve."],
  ["Which AI writes the posts?", "Either. Your agent can write the text itself, or ask WePosted’s own AI, which knows your strategy, your voice and each channel’s limits. Only drafts by WePosted’s AI count towards your plan."],
  ["What does it cost?", `Nothing extra. It’s part of every plan, from $${cheapest} a month, and of your own copy, which is free to run.`],
  ["What can an agent never do?", "It can’t connect channels, invite people, see or change your plan, make keys, or open a brand you didn’t pick. Your password is never shared with it."],
];
const FOR: [IconName, string, string][] = [
  ["person", "Founders", "Tell your agent what shipped while you remember why it matters. The post is a draft before you’re back in the editor."],
  ["code", "Developers", "Turn commits and release notes into posts without leaving Claude Code or Codex."],
  ["pen", "Creators", "Talk an idea through first, then keep the good version. It fits each channel’s limits by itself."],
  ["people", "Agencies", "Connect one brand at a time. An agent only ever sees the client you picked for it."],
];

const by = (id: string) => AGENTS.find((a) => a.id === id)!;
const small = (id: string) => <img src={`/agents/${by(id).logo}`} width={24} height={24} alt="" />;

export default function Page() {
  return (
    <Frame at="/mcp" data={[breadcrumbs("/mcp"), faqData(`${SITE}/mcp#questions`, QUESTIONS)]}>
      <div className={m.hero}>
        <span className={m.tag}><b>WePosted</b>MCP server</span>
        <h1>Social and organic marketing, in the chat you already use</h1>
        <p>Connect WePosted to ChatGPT, Claude, Grok or {AGENTS.length - 3} others in about a minute. Then ask for a post, a plan for the week, or what’s waiting for you.</p>
        <Address><a className={`${s.b} ${s.ink}`} href="#connect">Connect WePosted</a></Address>
        <p className={m.small}>Paste this address into your agent and sign in. You don’t need a key. <a className={s.u} href="#connect">See the steps</a></p>
        <ChatExample />
      </div>

      <section className={s.part} id="how">
        <h2 className={s.h2}>Set up once, then ask</h2>
        <ol className={`${s.grid} ${s.three}`}>
          <li><h3>Give your agent the address</h3><p>In most apps it goes under connectors, plugins or MCP servers. In a terminal it’s one command.</p></li>
          <li><h3>Sign in and choose</h3><p>WePosted opens in your browser. Pick a brand, and whether the agent may look, write or publish.</p></li>
          <li><h3>Ask in plain words</h3><p>It reads your strategy first, so you don’t have to explain who you are every time.</p></li>
        </ol>
      </section>

      <section className={s.part} id="connect">
        <div className={m.head}><h2 className={s.h2}>Connect WePosted to your agent</h2><p>Pick yours, follow its steps, and sign in when it asks.</p></div>
        <Connect />
        <p className={s.fine}>These steps come from each maker’s own guide, and we haven’t tried them all ourselves. The names and logos belong to their owners, and WePosted isn’t connected with them. Running your own copy? Use its address instead of {new URL(MCP_ADDRESS).host}.</p>
      </section>

      <section className={s.part} id="control">
        <div className={m.head}><h2 className={s.h2}>You decide how far it can go</h2><p>An agent can plan and draft on its own. Going public takes a permission that starts switched off.</p></div>
        <ul className={m.trust}>
          <li><div className={m.scene} aria-hidden><div className={m.piece}><div><img src="/platforms/linkedin.svg" width={24} height={24} alt="" /><b>LinkedIn post</b><span className={m.wait}>Waiting for you</span></div><small>We made WePosted open source, so you can read the code before you trust it.</small><div><span className={m.yes}>Approve</span><span className={m.edit}>Edit</span></div></div></div><h3>Nothing goes out without you</h3><p>What your agent writes waits in WePosted until you approve it.</p></li>
          <li><div className={m.scene} aria-hidden><div className={m.piece}><div><b>Look</b><span className={m.switch} data-on /></div><div><b>Write</b><span className={m.switch} data-on /></div><div><b>Publish</b><span className={m.switch} /></div></div></div><h3>You choose what it may do</h3><p>Looking, writing and publishing are separate. An agent never sees the tools you didn’t allow.</p></li>
          <li><div className={m.scene} aria-hidden><div className={m.piece}><div>{small("chatgpt")}<b>ChatGPT</b><small>Used today</small></div><div>{small("claude-code")}<b>Claude Code</b><small>Used yesterday</small></div><div>{small("manus")}<b>Manus</b><span className={m.edit}>Disconnect</span></div></div></div><h3>Disconnect it any time</h3><p>Every agent you let in is listed in Settings. Disconnect one and it stops right away.</p></li>
        </ul>
      </section>

      <section className={s.part} id="who">
        <h2 className={s.h2}>For whoever does the posting</h2>
        <dl className={`${s.grid} ${m.for}`}>{FOR.map(([icon, name, text]) => <div key={name}><dt><Icon name={icon} size={20} />{name}</dt><dd>{text}</dd></div>)}</dl>
      </section>

      <section className={s.part} id="pricing">
        <h2 className={s.h2}>Part of every plan</h2>
        <Prices />
        <p className={s.fine}>In US dollars, before any sales tax. Sign-in to the version we host isn’t open to everyone yet. You can <a className={s.u} href="/open-source">run your own copy</a> today. <a className={s.u} href="/pricing">Compare the plans</a></p>
      </section>

      <section className={s.part} id="questions">
        <h2 className={s.h2}>Questions about agents</h2>
        <Faq list={QUESTIONS} />
        <p className={s.fine}>Something not working? <a className={s.u} href={`${REPO}/issues`}>Tell us on GitHub</a>.</p>
      </section>
      <End title="Ask for your first post" text="Set up your brand from your website, then connect the agent you already have open." />
    </Frame>
  );
}
