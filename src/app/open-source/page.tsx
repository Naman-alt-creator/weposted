import { pageMetadata, REPO } from "@/core/site";
import { Part, Site } from "@/ui/site";
import s from "@/ui/site.module.css";

export const metadata = pageMetadata("/open-source");

const START = `git clone ${REPO}.git
cd weposted
npm install
cp .env.example .env
npm run dev`;
const CLI = `node cli/weposted.mjs login
node cli/weposted.mjs posts create --title "Shorter onboarding" --body-file post.md
node cli/weposted.mjs posts adapt <id> --platforms linkedin,x
node cli/weposted.mjs posts schedule <id> --mode queue`;
const MCP = `claude mcp add --transport http weposted http://localhost:3000/api/mcp`;
const Win = ({ d }: { d: string }) => <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" aria-hidden="true"><path d={d} /></svg>;
/** A terminal window. The prompts are drawn by the stylesheet, so copying gives only the commands. */
const Term = ({ title, children }: { title: string; children: string }) => (
  <figure className={s.term}>
    <figcaption><span className={s.tab}><i aria-hidden="true">&gt;_</i>{title}<Win d="M3 3l6 6M9 3 3 9" /></span><Win d="M6 2v8M2 6h8" /><span className={s.win} aria-hidden="true"><Win d="M2 6.5h8" /><Win d="M2.5 2.5h7v7h-7z" /><Win d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></span></figcaption>
    <pre tabIndex={0}>{children.split(/(?<!\\)\n/).map((line, i) => <span key={line}>{i > 0 && "\n"}<i className={s.at} aria-hidden="true" />{line}</span>)}{"\n"}<i className={s.at} aria-hidden="true" /><i className={s.cursor} aria-hidden="true" /></pre>
  </figure>
);

export default function Page() {
  return (
    <Site at="/open-source" title="Open source, and yours to run" intro="Read the code before you trust it with your accounts. Change it, or run the whole thing on your own server for $0, with every feature and no limits."
      actions={<><a className={`${s.b} ${s.ink}`} href={REPO}>See the code on GitHub</a><a className={s.b} href={`${REPO}/blob/main/docs/API.md`}>API guide</a></>}
      end={{ title: "Or let us run it", text: "The hosted version is the same code. We look after the server, the AI and the updates." }}>
      <section className={s.part} id="run">
        <div className={s.split}>
          <div><h2 className={s.h2}>Run your own copy</h2><p className={s.lede}>You need Node.js 20.9 or later. A database is built in, and without an AI key it uses simple templates, so you can look around before you set up anything else.</p></div>
          <div><Term title="In a terminal">{START}</Term><p className={s.fine}>In .env, set AUTH_SECRET. Add WEPOSTED_SANDBOX=true to try publishing with test accounts that post nothing. Then open localhost:3000. For real writing, add a Claude or OpenAI key. To put it on a server, <a className={s.u} href={`${REPO}/blob/main/docs/SELF_HOSTING.md`}>follow the Docker guide</a>.</p></div>
        </div>
      </section>
      <section className={s.part} id="tools">
        <div className={s.split}>
          <div><h2 className={s.h2}>Use it without the app</h2><p className={s.lede}>What you can do in the app also works through a REST API, from a terminal, and from AI assistants that speak MCP. You choose what each key may do, and publishing is a permission of its own.</p></div>
          <div><Term title="Command line">{CLI}</Term><Term title="Claude Code, over MCP">{MCP}</Term></div>
        </div>
      </section>
      <Part id="licence" title="What the licence lets you do" items={[
        ["Use it, for work too", "Run it for yourself, your company or your clients. There is nothing to pay us."],
        ["Change it", "Make it do what you need. If other people use your changed version, over a network too, the AGPL asks you to offer them its source code."],
        ["Leave whenever you like", <>Your posts live in your own database, on your own server. <a className={s.u} href="https://www.gnu.org/licenses/agpl-3.0.html">Read the full licence</a>; it’s what counts, not this summary.</>],
        ["Help build it", <>Found a problem, or missing a platform? <a className={s.u} href={`${REPO}/issues`}>Open an issue</a>. Most of a platform lives in one file, and the app, the API and the command line pick it up from there.</>],
      ]} />
    </Site>
  );
}
