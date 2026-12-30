// What each agent's work looks like, on its public page. The company in it is made up, and the page says so.
import type { ReactNode } from "react";
import { Icon } from "./icons";
import s from "./site.module.css";

const Lines = ({ list }: { list: [ok: boolean, text: string][] }) => <ul className={s.xl}>{list.map(([ok, t]) => <li key={t} data-ok={ok || undefined}><Icon name={ok ? "check" : "minus"} size={16} />{t}</li>)}</ul>;
const Two = ({ left, right }: { left: [string, ReactNode]; right: [string, ReactNode] }) => <div className={s.xa}>{[left, right].map(([name, body]) => <div key={name}><small>{name}</small>{body}</div>)}</div>;

const SHOWS: Record<string, { left: [string, ReactNode]; right: [string, ReactNode] }> = {
  reddit: {
    left: ["The thread", <><h3>How do you pay staff when everyone’s hours change each week?</h3><p>Someone with a small bakery does payroll in a spreadsheet and keeps getting overtime wrong.</p></>],
    right: ["The reply it drafts", <><p>Split it in two: one sheet where people write down their hours the same day, and one that only does the maths. Most overtime mistakes come from filling in hours from memory on Friday.</p><p>I make Loafly, which does the second part for bakeries, so I’m not neutral. The sheet works fine up to about five people.</p></>],
  },
  x: {
    left: ["Your idea", <p>Bakers fill in their hours on Friday from memory. That’s where overtime mistakes come from.</p>],
    right: ["The X version", <><p>Most payroll mistakes in a bakery happen on Friday.</p><p>That’s when people fill in Monday’s hours from memory.</p><p>Write them down the same day and half the problem is gone.</p></>],
  },
  linkedin: {
    left: ["Your idea", <p>Bakers fill in their hours on Friday from memory. That’s where overtime mistakes come from.</p>],
    right: ["The LinkedIn version", <><p>The payroll mistake I see most in bakeries has nothing to do with payroll.</p><p>It’s Friday afternoon. Someone asks the team for their hours. Everyone tries to remember Monday.</p><p>We could build smarter overtime rules. What helped more was a sheet by the oven that people fill in before they go home.</p><p>What do you still do from memory?</p></>],
  },
  seo: {
    left: ["Fix first", <><h3>Pages that ask not to be in search</h3><p>/pricing has a noindex tag, so Google leaves it out of results.</p><Lines list={[[false, "/pricing: noindex"], [true, "Every page it opened works"], [true, "Your sitemap lists your pages"]]} /></>],
    right: ["Ready to paste", <><p>A title and description for /about, which had none:</p><h3>About Loafly: payroll made by two bakers</h3><p>Who runs Loafly, why we only work with bakeries, and how to reach us.</p></>],
  },
  geo: {
    left: ["The question", <><h3>What’s the best payroll software for a small bakery?</h3><p>Asked with live web search, without saying who wants to know.</p></>],
    right: ["What came back", <><Lines list={[[false, "You weren’t named"], [true, "Three other companies were"], [true, "Five pages were read for the answer"]]} /><p>Today’s change, for the top of /pricing: “Loafly runs payroll for bakeries with fewer than ten people. It costs $40 a month.”</p></>],
  },
  aeo: {
    left: ["What people ask", <Lines list={[[true, "What does Loafly cost? Answered on /pricing"], [false, "How long does it take to set up? Hard to find"], [false, "Does it work with my bank? Not answered"]]} />],
    right: ["The answer it wrote", <><h3>How long does it take to set up?</h3><p>Most bakeries set up Loafly in an afternoon.</p><p>For /how-it-works. The bank question is yours to answer: your pages don’t say which ones you support.</p></>],
  },
  code: {
    left: ["What the SEO agent found", <><h3>Pages without a description</h3><p>Google often shows it under the title. Without one it picks a sentence itself.</p><Lines list={[[false, "/about"], [false, "/pricing"]]} /></>],
    right: ["The pull request", <><h3>Site fixes: pages without a description</h3><p>Adds a description to two pages, written from what each page says. Two files, two lines.</p><Lines list={[[true, "Every change with its reason"], [false, "Left alone: the share picture, because there is none in the code yet"]]} /></>],
  },
  writer: {
    left: ["The article", <><h3>How to run payroll for a small bakery</h3><p>Write down hours the same day, work out overtime before tips, and pay on a fixed date. Here’s how each step goes wrong, and how to avoid it.</p></>],
    right: ["Beside it", <Lines list={[[true, "Answers the search in the first lines"], [true, "Links to three of your pages"], [true, "Picture made"], [false, "Check: “most bakeries pay weekly” isn’t on your pages"], [false, "Only you can add: what a real payday looks like"]]} />],
  },
};

export function AgentExample({ id }: { id: string }) {
  const x = SHOWS[id];
  return <section className={s.part} id="example" data-plain><h2 className={s.h2}>What you get</h2><Two {...x} /><p className={s.fine}>An example with a made-up company, Loafly.</p></section>;
}
