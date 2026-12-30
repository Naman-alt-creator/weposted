import { Mark } from "@/ui/icons";

/** Any address outside the app that doesn't exist. Without this, Next.js shows its own page, in its own colours. */
export default function NotFound() {
  return (
    <div className="door out">
      <header><a href="/" className="brand"><Mark />WePosted</a></header>
      <main className="arrive"><div><h1>There&apos;s no page here</h1><p>The address may have a typo, or the page has moved.</p><p style={{ marginTop: 24 }}><a className="btn primary" href="/">Go to WePosted</a></p></div></main>
    </div>
  );
}
