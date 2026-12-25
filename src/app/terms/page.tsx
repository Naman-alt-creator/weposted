import { pageMetadata } from "@/core/site";
import { Contact, Legal } from "@/ui/legal";
import { PLANS } from "@/core/plans";

export const metadata = pageMetadata("/terms");
export const dynamic = "force-dynamic"; // the support address is set on the server

export default function Page() {
  return (
    <Legal at="terms" title="Terms of service" intro="These cover the WePosted we host. If you run the code on your own server, only its licence, AGPL-3.0, applies.">
      <section><h2>What WePosted does</h2><p>WePosted reads the public pages and profiles you link to, drafts a content strategy, writes posts with AI and publishes the ones you approve to the accounts you connect. It never publishes a post you haven&apos;t approved.</p></section>
      <section><h2>Your account</h2><p>You need to be at least 18 and allowed to post for the brands and accounts you connect. Keep your sign-in and API keys to yourself. You are responsible for what teammates you invite do in your brands.</p></section>
      <section><h2>Your posts</h2><p>What you write and what WePosted writes for you is yours. You let us store it, send it to the AI service that writes for you and publish it where you ask, and nothing more. AI can be wrong, so read each post before you approve it. You are responsible for what goes out in your name.</p></section>
      <section><h2>What isn&apos;t allowed</h2><p>Don&apos;t use WePosted for spam, scams, harassment, hate, sexual content involving minors, impersonating others, content you have no right to use, or anything illegal. Each network&apos;s own rules apply too. We can pause or close an account that breaks these rules, and will tell you why.</p></section>
      <section><h2>Plans and payment</h2>
        <p>{PLANS.map((p) => `${p.name} is $${p.price / 100} a month`).join(", ")}, in US dollars, before any sales tax. A plan renews every month until you cancel, and each one has monthly limits shown on the pricing page and in Settings. Payments are handled by Dodo Payments, which sells the plan to you, charges your card, adds the tax due where you live and sends your invoices.</p>
        <p>If a price changes, we tell you at least 30 days before it applies to you. Networks may charge you themselves if you connect your own developer app, as X does.</p>
      </section>
      <section><h2>Cancelling</h2><p>Cancel any time in Settings under Plan. Your plan keeps working until the paid month ends. How refunds work is on the <a className="link" href="/refunds">refunds page</a>.</p></section>
      <section><h2>Networks and outages</h2><p>Publishing depends on services we don&apos;t control. A network can go down, change its rules or stop accepting posts, and WePosted can have faults of its own. We provide it as it is and don&apos;t promise that every post goes out on time, or any number of views, followers or sales.</p></section>
      <section><h2>Our responsibility</h2><p>As far as the law allows, we aren&apos;t liable for indirect losses such as lost profit or lost data, and our total liability is limited to what you paid in the 12 months before the problem. Nothing here takes away rights the law gives you.</p></section>
      <section><h2>Changes and questions</h2><p>If these terms change in a way that matters, we tell you in the app before it happens. Questions go to <Contact />.</p></section>
    </Legal>
  );
}
