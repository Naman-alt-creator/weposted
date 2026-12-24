import Link from "next/link";
import { Mark } from "@/ui/icons";

/** Any address outside the app that doesn't exist. Without this, Next.js shows its own page, which can be dark. */
export default function NotFound() {
  return (
    <div className="door">
      <header><Link href="/" className="brand"><Mark />WePosted</Link></header>
      <main className="arrive"><div><h1>There&apos;s no page here</h1><p>The address may have a typo, or the page has moved.</p><p style={{ marginTop: 24 }}><Link className="btn primary" href="/">Go to WePosted</Link></p></div></main>
    </div>
  );
}
