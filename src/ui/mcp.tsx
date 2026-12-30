"use client";
// The parts of the MCP page that people can try: the address to copy, an example chat, and the steps for each agent.
import Link from "next/link";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { AGENT_GROUPS, agentPath, AGENTS, MCP_ADDRESS, type Agent, type Step } from "@/core/ai-agents";
import { AgentLogo } from "./agent-logo";
import { Icon, Mark } from "./icons";
import m from "./mcp.module.css";
import s from "./site.module.css";

/** Copies, and says so in the button itself: these pages have no other place for messages. */
export function Copy({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [said, setSaid] = useState<string | null>(null);
  const say = (t: string) => { setSaid(t); setTimeout(() => setSaid(null), 1600); };
  return <button type="button" className={className ?? m.copy} aria-label={said ?? label} onClick={() => navigator.clipboard.writeText(text).then(() => say("Copied"), () => say("Select it and copy"))}><Icon name={said === "Copied" ? "check" : "copy"} size={16} /><span aria-live="polite">{said ?? ""}</span></button>;
}

export const Address = ({ children }: { children?: ReactNode }) => (
  <div className={m.address}><Icon name="link" size={18} /><code>{MCP_ADDRESS}</code><Copy text={MCP_ADDRESS} label="Copy the address" />{children}</div>
);

/** Left and right (or up and down) move between tabs, as people using a keyboard expect. */
const arrows = (e: KeyboardEvent<HTMLElement>) => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!step) return;
  const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')], next = tabs[(tabs.indexOf(document.activeElement as HTMLElement) + step + tabs.length) % tabs.length];
  e.preventDefault(); next.focus(); next.click();
};

// ---------- an example chat ----------
type Card = { on: string; name: string; text: string; foot: string; warn?: boolean };
const SCENES: { ask: string; did: string; cards: Card[]; say: string }[] = [
  { ask: "Plan our launch posts for this week.", did: "Read your strategy, wrote a version for each channel and picked times", cards: [
    { on: "linkedin", name: "LinkedIn", text: "We made WePosted open source, so you can read the code before you trust it with your accounts.", foot: "Tue, 9:00 AM" },
    { on: "x", name: "X", text: "WePosted is open source. Write one post, get a version for each platform, and approve them before they go out.", foot: "Wed, 12:30 PM" },
    { on: "threads", name: "Threads", text: "Something we learned building a marketing tool: LinkedIn won’t tell us how your post did.", foot: "Thu, 5:00 PM" }],
    say: "All three are drafts in WePosted. Nothing goes out until you approve it." },
  { ask: "Is everything in the LinkedIn one true?", did: "Compared it with what you wrote", cards: [
    { on: "linkedin", name: "LinkedIn", text: "“The only open source tool of its kind”", foot: "This isn’t in your original", warn: true }],
    say: "One line claims something you didn’t say. Take it out, or tell me what backs it up." },
  { ask: "Make it fit Threads and Facebook too.", did: "Wrote two versions inside their limits", cards: [
    { on: "threads", name: "Threads", text: "We made WePosted open source. You write a post once, and it drafts a version for each place you post.", foot: "Fits in 500 characters" },
    { on: "facebook", name: "Facebook", text: "WePosted is open source now, and you can run it on your own server.", foot: "Short enough to read without “See more”" }],
    say: "Both are saved with the same post, so you approve them together." },
  { ask: "What’s still waiting for me?", did: "Looked at your drafts", cards: [
    { on: "linkedin", name: "LinkedIn", text: "Launch post", foot: "Waiting for your yes" },
    { on: "x", name: "X", text: "Launch thread, 3 posts", foot: "Waiting for your yes" }],
    say: "Two posts for this week. Open WePosted to approve them." },
];
const SHOWN = ["chatgpt", "claude", "grok", "gemini", "perplexity", "manus"].map((id) => AGENTS.find((a) => a.id === id)!);

export function ChatExample() {
  const [who, setWho] = useState(SHOWN[0]), [n, setN] = useState(0), id = useId(), scene = SCENES[n];
  return (
    <figure className={m.demo}>
      <div className={m.who} role="tablist" aria-label="Show it in" onKeyDown={arrows}>{SHOWN.map((a) => <button key={a.id} type="button" role="tab" aria-selected={a === who} aria-controls={id} tabIndex={a === who ? 0 : -1} onClick={() => setWho(a)}><AgentLogo a={a} size={20} />{a.name}</button>)}</div>
      <div className={m.frame}>
        <div className={m.chat} id={id} role="tabpanel" aria-label={`An example in ${who.name}`}>
          <header><b>{who.name}</b><span><i />WePosted</span></header>
          <div className={m.talk} key={n} aria-live="polite">
            <p className={m.mine}>{scene.ask}</p>
            <p className={m.did}><span><Mark /></span><b>Used WePosted</b>{scene.did}</p>
            <ul data-n={scene.cards.length}>{scene.cards.map((c) => <li key={c.on}><b><img src={`/platforms/${c.on}.svg`} width={20} height={20} alt="" />{c.name}</b><p>{c.text}</p><small className={c.warn ? m.warn : undefined}>{c.foot}</small></li>)}</ul>
            <p>{scene.say}</p>
          </div>
          <div className={m.box} aria-hidden><Icon name="plus" size={18} />Ask anything<span><Icon name="plug" size={14} />WePosted</span></div>
        </div>
        <div className={m.asks} role="tablist" aria-label="Questions to try" onKeyDown={arrows}>{SCENES.map((x, i) => <button key={x.ask} type="button" role="tab" aria-selected={i === n} aria-controls={id} tabIndex={i === n ? 0 : -1} onClick={() => setN(i)}>{x.ask}</button>)}</div>
      </div>
      <figcaption>An example, made with our own launch post.</figcaption>
    </figure>
  );
}

// ---------- the steps ----------
export const Code = ({ code }: { code: string }) => <div className={m.code}><pre tabIndex={0}>{code}</pre><Copy text={code} label="Copy this" /></div>;
const One = ({ step }: { step: Step }) => <><p>{step.do}</p>{step.code && <Code code={step.code} />}</>;

export const Steps = ({ a }: { a: Agent }) => (
  <>
    <ol className={m.steps}>{a.steps.map((x) => <li key={x.do}><One step={x} /></li>)}
      <li className={m.done}><p><b>You’re connected. Try asking:</b></p><q>{a.ask}</q></li></ol>
    {a.withKey && <details className={m.key}><summary><Icon name="key" size={16} />Use a key instead</summary><div><One step={a.withKey} /><p>Make one in <a className={s.u} href="/settings/developer">Settings, under Developer</a>.</p></div></details>}
  </>
);

export function Connect() {
  const [now, setNow] = useState(AGENTS[0]), id = useId();
  return (
    <div className={m.connect}>
      <div className={m.list} role="tablist" aria-label="Your agent" aria-orientation="vertical" onKeyDown={arrows}>
        {(Object.keys(AGENT_GROUPS) as (keyof typeof AGENT_GROUPS)[]).map((g) => (
          <div key={g} role="presentation"><span role="presentation">{AGENT_GROUPS[g]}</span>
            {AGENTS.filter((a) => a.group === g).map((a) => <button key={a.id} type="button" role="tab" id={`${id}-${a.id}`} aria-selected={a === now} aria-controls={id} tabIndex={a === now ? 0 : -1} onClick={() => setNow(a)}><AgentLogo a={a} size={32} /><span><b>{a.name}</b><small>{a.where}</small></span></button>)}
          </div>
        ))}
      </div>
      <div className={m.panel} id={id} role="tabpanel" aria-labelledby={`${id}-${now.id}`}>
        <header><AgentLogo a={now} size={48} /><div><h3>Connect {now.name}</h3><p>{now.steps.some((x) => /create a key/.test(x.do)) ? "With a key you make in WePosted" : "You sign in with your WePosted account"}</p></div>
          {now.open && <a className={s.b} href={now.open[1]} target="_blank" rel="noreferrer">{now.open[0]}</a>}</header>
        <Steps a={now} key={now.id} />
        <p className={m.more}><Link className={s.u} href={agentPath(now)}>What to know about {now.name}</Link></p>
      </div>
    </div>
  );
}
