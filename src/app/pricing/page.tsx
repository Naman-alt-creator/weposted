import { CHANNELS_PER_DRAFT, PLANS, type Plan } from "@/core/plans";
import { pageMetadata, SITE } from "@/core/site";
import { Prices } from "@/ui/prices";
import { Site } from "@/ui/site";
import s from "@/ui/site.module.css";

export const metadata = pageMetadata("/pricing");

const yes = (b: boolean) => (b ? "Yes" : "No");
const ROWS: [name: string, self: string, paid: (p: Plan) => string][] = [
  ["Brands", "1 for each person", () => "1"],
  ["Accounts on each channel", "1", () => "1"],
  ["AI drafts a month", "No limit, with your own AI key", (p) => String(p.drafts)],
  ["AI pictures a month", "No limit, with your own OpenAI key", (p) => String(p.extras.picture)],
  ["Articles for your site a month", "No limit, with your own AI key", (p) => String(p.extras.article)],
  ["Reddit replies a month", "No limit, with your own AI key", (p) => String(p.extras.reply)],
  ["Searches for Reddit threads a month", "No limit, with your own AI key", (p) => String(p.extras.search)],
  ["Questions tracked in AI answers", "30", (p) => `${p.tracked}, asked twice a month`],
  ["Checks of what your pages answer", "No limit, with your own AI key", (p) => String(p.extras.answer)],
  ["Pull requests a month, with up to 5 site fixes in each", "No limit, with your own AI key", (p) => String(p.extras.fix)],
  ["SEO checks", `Every day, up to ${PLANS[1].pages} pages`, (p) => `Every day, up to ${p.pages} pages`],
  ["Competitors’ sites watched", String(PLANS[1].rivals), (p) => String(p.rivals)],
  ["Posts from your GitHub releases", "Yes", (p) => yes(p.releases)],
  ["New versions of pages that lose clicks", "Yes", (p) => yes(p.refresh)],
  ["No limits on AI work with your own OpenAI key", "Yes", (p) => yes(p.ownKey)],
  ["X posts a month", "No limit, through your own X app", (p) => String(p.paidPosts)],
  ["X posts with a link", "No limit, through your own X app", (p) => (p.paidLinks ? String(p.paidLinks) : "Through your own X app")],
  ["Learns from your edits", "Yes", (p) => yes(p.learning)],
  ["Space for pictures and videos", "As much as your server has", (p) => `${p.storage} GB`],
  ["API, command line and MCP", "Yes", () => "Yes"],
  ["Who keeps it running", "You", () => "We do"],
];

/** Shown on the page and told to search engines, word for word the same. */
const QUESTIONS: [string, string][] = [
  ["What counts as one AI draft?", `One post, with its versions for up to ${CHANNELS_PER_DRAFT} channels. Rewriting it doesn’t use another one. Pictures, articles, Reddit replies, tracked questions, answer checks and pull requests have their own amounts, so they don’t use up your drafts, and SEO checks don’t count at all. In a busy month, later posts and articles are written by a lighter AI model. In a very busy one, extra rewrites and chat can pause until the next month, but the drafts in your plan always get written.`],
  ["What happens when I use my own OpenAI key?", "On Pro, the limits on drafts, pictures, articles, Reddit replies, answer checks and pull requests go away, and OpenAI bills you for what you use. Questions tracked and pages read stay as they are, and so does the limit on X posts. If the key stops working, you go back to the amounts in your plan, and we tell you."],
  ["What do the AI pictures look like?", "An illustration, a photo or simple shapes, made from your post or from what you describe. They have no words or logos in them and show no real people. Every one you make counts, including when you ask for a change, and they all stay in your files. WePosted doesn’t make video."],
  ["What happens when I’ve used all my drafts?", "You can still write posts yourself and publish them. Your drafts start again a month after your plan began, or right away if you move to a bigger plan."],
  ["Can I add a second brand or a second X account?", "No. WePosted is for one person and one brand, with one account on each channel. That keeps each channel’s agent on one voice. You can disconnect an account and connect another at any time."],
  ["Why is there a limit on X posts?", "X charges for every post an app sends, and over ten times more for one with a link, so the plans leave links on X out. Connect your own X app and both limits go away: X then bills you directly."],
  ["What does running it myself cost?", "WePosted itself costs nothing. You pay for your server, your AI provider and any network that charges you, such as X."],
  ["Can I change plan or cancel?", "Yes, in Settings under Plan. A bigger plan starts as soon as your payment goes through, usually right away, and you pay its price less what’s left of your current month. A smaller one starts when your paid month ends. If you cancel, you keep your plan until then."],
  ["Can I get my money back?", "Yes. Write to us within 7 days of your first payment and you get all of it back, without giving a reason. Later payments aren’t refunded."],
  ["Can I start on a paid plan today?", "Not everyone can yet. The hosted app is still being set up, and sign-in isn’t open to everyone. You can run your own copy today."],
];
const data = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "FAQPage", "@id": `${SITE}/pricing#questions`, mainEntity: QUESTIONS.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })) },
    { "@type": "Service", "@id": `${SITE}/#service`, name: "WePosted", serviceType: "Social and organic marketing", offers: [["Self-hosted", 0], ...PLANS.map((p) => [p.name, p.price / 100])].map(([name, price]) => ({ "@type": "Offer", name, price: String(price), priceCurrency: "USD", url: `${SITE}/pricing` })) },
  ],
};

export default function Page() {
  return (
    <Site at="/pricing" title="Pricing" intro="Run it yourself for free, or let us run it for you." data={data} end={{ title: "Look around first", text: "See the strategy it drafts from your website, then choose a plan." }}>
      <div className={`${s.part} ${s.near}`}>
        <Prices as="h2" />
        <p className={s.fine}>In US dollars, before any sales tax. <a className={s.u} href="/refunds">Full refund</a> within 7 days of your first payment.</p>
      </div>
      <section className={s.part} id="compare">
        <h2 className={s.h2}>Compare the plans</h2>
        <table>
          <thead><tr><th scope="col">What you get</th><th scope="col">Self-hosted, $0</th>{PLANS.map((p) => <th key={p.id} scope="col">{p.name}, ${p.price / 100}</th>)}</tr></thead>
          <tbody>{ROWS.map(([name, self, paid]) => <tr key={name}><th scope="row">{name}</th><td data-label="Self-hosted">{self}</td>{PLANS.map((p) => <td key={p.id} data-label={p.name}>{paid(p)}</td>)}</tr>)}</tbody>
        </table>
        <p className={s.fine}>Some networks must approve our app before you can connect them on the hosted version. <a className={s.u} href="/platforms#ready">See which</a>.</p>
      </section>
      <section className={s.part} id="questions">
        <h2 className={s.h2}>Questions about paying</h2>
        <dl className={s.grid}>{QUESTIONS.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
      </section>
    </Site>
  );
}
