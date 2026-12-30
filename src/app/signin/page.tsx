import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser, devLoginEnabled, googleEnabled, signIn } from "@/auth";
import { billingOn } from "@/core/plans";
import { Mark } from "@/ui/icons";
import { KeepIdea } from "@/ui/keep-idea";
import { Trail } from "@/ui/trail";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentUser()) redirect("/home");
  const { error } = await searchParams;
  return (
    <div className="door setup">
      <KeepIdea />
      <header><a href="/" className="brand"><Mark />WePosted</a>{!billingOn() && <Trail at={1} />}</header>
      <main className="arrive">
        <div><h1>Your autonomous AI social media manager.</h1><p>Paste a link that says who you are and it drafts your strategy. You approve every post before it goes out.</p></div>
        {error && <div className="banner failed" role="alert">{error === "AccessDenied" ? "That account can't sign in here. Ask the person who runs it to add your email." : "That sign-in didn't work. Try again."}</div>}
        <div className="section">
          {googleEnabled && <form action={async () => { "use server"; await signIn("google", { redirectTo: "/home" }); }}><button className="btn big primary wide">Continue with Google</button></form>}
          {devLoginEnabled && <form action={async () => { "use server"; await signIn("dev", { redirectTo: "/home" }); }}><button className={`btn big wide${googleEnabled ? "" : " primary"}`}>Continue as dev user</button></form>}
          {!googleEnabled && !devLoginEnabled && <p className="muted">No sign-in method is set up on this server. Add AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET.</p>}
        </div>
        <section className="section" style={{ gap: 16 }}><h2>What happens next</h2>
          {billingOn() ? <ol className="next"><li><b>Paste a link</b><span className="muted">Say what you want from posting, and WePosted drafts a strategy. You see it before you pay.</span></li><li><b>Choose a plan</b><span className="muted">Full refund within 7 days of your first payment.</span></li><li><b>Connect your channels</b><span className="muted">It writes your week for them, and you approve it.</span></li></ol> : <ol className="next"><li><b>Say what you want</b><span className="muted">What posting is for, and the kinds of posts you like.</span></li><li><b>Paste a link</b><span className="muted">Your website, a profile or a blog. WePosted drafts a strategy and you fix what&apos;s off.</span></li><li><b>Connect a channel</b><span className="muted">Its agent writes your first week, and you approve it.</span></li></ol>}</section>
        <p className="meta">WePosted only publishes what you approve. It never sends messages or comments for you. By signing in you agree to the <Link className="link" href="/terms">terms</Link> and <Link className="link" href="/privacy">privacy policy</Link>.</p>
      </main>
    </div>
  );
}
