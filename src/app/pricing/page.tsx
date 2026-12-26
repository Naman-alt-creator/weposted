import { publicPlan } from "@/core/billing";
import { CHANNELS_PER_DRAFT, PLANS, type Plan } from "@/core/plans";
import { pageMetadata, REPO, SITE } from "@/core/site";
import { PLATFORMS } from "@/platforms";
import { includes } from "@/ui/plan-list";
import { Site } from "@/ui/site";
import s from "@/ui/site.module.css";

export const metadata = pageMetadata("/pricing");

const yes = (b: boolean) => (b ? "Yes" : "No");
const own = (p: Plan, n: number) => (p.ownAppOnly ? "No limit, through your own X app" : String(n));
const ROWS: [name: string, self: string, paid: (p: Plan) => string][] = [
  ["Brands", "No limit", (p) => String(p.brands)],
  ["Connected channels", "No limit", (p) => (p.channels === Infinity ? "No limit" : `Up to ${p.channels}`)],
  ["AI drafts a month", "No limit, with your own AI key", (p) => String(p.drafts)],
  ["X posts a month", "No limit, through your own X app", (p) => own(p, p.paidPosts)],
  ["X posts with a link", "No limit, through your own X app", (p) => own(p, p.paidLinks)],
  ["Learns from your edits", "Yes", (p) => yes(p.learning)],
  ["Teammates", "No limit", (p) => (p.team ? "No limit" : "Just you")],
  ["Approval links for clients", "Yes", (p) => yes(p.team)],
  ["API, command line and MCP", "Yes", () => "Yes"],
  ["Who keeps it running", "You", () => "We do"],
];

/** Shown on the page and told to search engines, word for word the same. */
const QUESTIONS: [string, string][] = [
  ["What counts as one AI draft?", `One post, with its versions for up to ${CHANNELS_PER_DRAFT} channels. Rewriting it doesn’t use another one. In a very heavy month, extra rewrites and chat can pause until the next month, but the drafts in your plan always get written.`],
  ["What happens when I’ve used all my drafts?", "You can still write posts yourself, schedule them and publish them. Your drafts start again a month after your plan began, or right away if you move to a bigger plan."],
  ["Why is there a limit on X posts?", "X charges for every post an app sends, and much more for one with a link. Connect your own X app and our limit goes away: X then bills you directly."],
  ["What does running it myself cost?", "WePosted itself costs nothing. You pay for your server, your AI provider and any network that charges you, such as X."],
  ["Can I change plan or cancel?", "Yes, in Settings under Plan. A bigger plan starts right away, and you pay its price less what’s left of your current month. A smaller one starts when your paid month ends. If you cancel, you keep your plan until then."],
  ["Can I get my money back?", "Yes. Write to us within 7 days of your first payment and you get all of it back, without giving a reason. Later payments aren’t refunded."],
  ["Can I start on a paid plan today?", "Not everyone can yet. The hosted app is still being set up, and sign-in isn’t open to everyone. You can run your own copy today."],
];
const data = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "FAQPage", "@id": `${SITE}/pricing#questions`, mainEntity: QUESTIONS.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })) },
    { "@type": "Service", "@id": `${SITE}/#service`, name: "WePosted", serviceType: "Social media management", offers: [["Self-hosted", 0], ...PLANS.map((p) => [p.name, p.price / 100])].map(([name, price]) => ({ "@type": "Offer", name, price: String(price), priceCurrency: "USD", url: `${SITE}/pricing` })) },
  ],
};

export default function Page() {
  return (
    <Site at="/pricing" title="Pricing" intro="Run it yourself for free, or let us run it for you." data={data} end={{ title: "Look around first", text: "See the strategy it drafts from your link, then choose a plan." }}>
      <div className={`${s.part} ${s.near}`}>
        <ul className={s.plans} style={{ marginTop: 0 }}>
          <li><h2>Self-hosted</h2><p className={s.price}><b>$0</b> on your own server</p><ul><li>Every feature, no limits</li><li>All {PLATFORMS.length} channels, with your own API keys</li><li>Your own AI key</li><li>Open source under AGPL-3.0</li></ul><a className={s.b} href={`${REPO}#quick-start`}>Get the code</a></li>
          {PLANS.map((p) => <li key={p.id}><h2>{p.name}</h2><p className={s.price}><b>${p.price / 100}</b> a month</p><ul>{includes(publicPlan(p)).map((line) => <li key={line}>{line}</li>)}</ul><a className={s.b} href="/signin">Choose {p.name}</a></li>)}
        </ul>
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
        <div className={s.split}><h2 className={s.h2}>Questions about paying</h2><dl className={s.list}>{QUESTIONS.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl></div>
      </section>
    </Site>
  );
}
