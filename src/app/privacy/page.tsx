import { pageMetadata } from "@/core/site";
import { Contact, Legal } from "@/ui/legal";

export const metadata = pageMetadata("/privacy");
export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <Legal at="privacy" title="Privacy" intro="What the WePosted we host keeps about you, who else sees it and how to have it deleted. If you run the code yourself, your data stays with you.">
      <section><h2>What we keep</h2><ul>
        <li><b>From your Google sign-in:</b> your name and email address. We don&apos;t ask for your mail, files or contacts.</li>
        <li><b>What you put in:</b> the links you paste, your answers in setup, and what you write about yourself, strategy, brand voice, posts, articles, images, videos and chats, and what our checks of your website found.</li>
        <li><b>For each channel you connect:</b> its name, and the key that lets us post to it. Keys are stored encrypted.</li>
        <li><b>Results:</b> the views, likes, comments and follower counts a network shares about your own posts.</li>
        <li><b>From Google Search Console and Analytics, if you connect them:</b> totals for your website from the last 28 days, such as clicks, searches, visits and where they came from. Nothing about single visitors. The keys are stored encrypted.</li>
        <li><b>From GitHub, if you connect it:</b> the names of the repositories you allow, a key to the one you pick, stored encrypted, and the lines the Coding agent changed. On plans that write posts from releases, we read the notes of new ones. We don&apos;t keep a copy of your code.</li>
        <li><b>Your own OpenAI key, if you add one:</b> stored encrypted, used only for your brand&apos;s work and never shown again.</li>
        <li><b>For paid plans:</b> which plan you have and when it renews. Your card number goes to Dodo Payments, and we never see it.</li>
        <li><b>From the free tools:</b> nothing you type. Three of them have our server open the address you give, and we don&apos;t keep it. To stop misuse we count how often that happens, with a scrambled form of your internet address that is deleted within three days.</li>
      </ul></section>
      <section><h2>What we do with it</h2><p>We use it to write and publish your posts and to show you how they did. We don&apos;t sell it, show ads or use your posts to train AI.</p></section>
      <section><h2>Who else handles it</h2><ul>
        <li><b>OpenAI or Anthropic</b> get your posts, their results, your strategy, what you ask in the chat and the public pages we read, so they can write and answer for you. The questions you have the GEO agent ask go to them too, without your name, and they may look them up on the web. If you connect Search Console, the searches your site nearly ranks for go to them when you ask what to write next or which questions your site should answer, and the searches Google shows a page for when you have that page updated. When you use the Coding agent, they get the names of the files in your website&apos;s code and up to ten of those files.</li>
        <li><b>GitHub</b>, if you connect it, gets the changes and articles you ask us to propose there.</li>
        {process.env.PERPLEXITY_API_KEY && <li><b>Perplexity</b> gets the questions you have the GEO agent ask, without your name, and answers them.</li>}
        {process.env.TAVILY_API_KEY && <li><b>Tavily</b> helps with the first research. It gets the name and address of your website, the kind of product you make, who buys it and the addresses of your competitors, and sends back what public pages say.</li>}
        <li><b>The networks and blogs you connect</b> get the posts and articles you approve.</li>
        <li><b>Dodo Payments</b> handles payments, tax and invoices.</li>
        <li><b>Vercel</b> runs the app and stores files, measures how fast pages load and counts visits to our public pages, without cookies. <b>Supabase</b> stores the database. Both may do so outside your country.</li>
        <li><b>Google</b> signs you in and serves the font on our front page.{process.env.PAGESPEED_API_KEY && " The site audit gives it the address of your home page, to test how fast it is."}</li>
      </ul></section>
      <section><h2>Information from Google</h2><p>If you connect Search Console or Analytics, we can only read them, to show you your numbers and suggest what to improve or write. We don&apos;t use any of it for ads or to train AI, and disconnecting deletes it. Our use of information from Google APIs follows the <a className="link" href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including its Limited Use rules. You can remove access in your <a className="link" href="https://myaccount.google.com/permissions">Google account</a>. Google&apos;s <a className="link" href="https://policies.google.com/privacy">privacy policy</a> applies there too.</p></section>
      <section><h2>Cookies</h2><p>One cookie keeps you signed in, until you sign out or haven&apos;t opened the app for 90 days, and a few short-lived ones protect the sign-in itself. Another remembers that you closed the chat. We use none for ads or for following you around.</p></section>
      <section><h2>How long we keep it</h2><p>Until you delete it. Disconnecting a channel removes its key. Deleting a brand in Settings removes its posts, files, strategy and results right away. Copies in backups go when those backups expire. Dodo Payments keeps invoices for as long as tax law asks.</p></section>
      <section><h2>Your choices</h2><p>In Settings, under Your account, you can download a copy of what you made and delete your account with everything in it. For anything else about your data, or if you can&apos;t sign in, write to <Contact />. We answer within 30 days.</p></section>
    </Legal>
  );
}
