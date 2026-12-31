import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { currentUser, devLoginEnabled, googleEnabled, passwordEnabled, signIn } from "@/auth";
import { hosted, openToAll } from "@/core/access";
import { billingOn } from "@/core/plans";
import { Mark } from "@/ui/icons";
import { KeepIdea } from "@/ui/keep-idea";
import { Trail } from "@/ui/trail";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

async function withPassword(form: FormData) {
  "use server";
  try { await signIn("owner", { password: form.get("password"), redirectTo: "/home" }); }
  catch (e) { if (e instanceof AuthError) redirect("/signin?error=password"); throw e; } // a sign-in that worked also ends in a throw: the redirect
}

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentUser()) redirect("/home");
  const { error } = await searchParams;
  const invited = hosted() && !openToAll(); // the WePosted we host, before it opens to everyone
  return (
    <div className="door setup out">
      <KeepIdea />
      <header><a href="/" className="brand"><Mark />WePosted</a>{!billingOn() && <Trail at={1} />}</header>
      <main className="arrive">
        <div><h1>WePosted, that does social and organic marketing for you</h1><p>Add your website to start. Nothing goes out without your yes.</p></div>
        {error && <div className="banner failed" role="alert">{error === "password" ? "That password isn't right, or it was tried too often. Check it, or wait a minute." : error === "AccessDenied" ? invited ? "That Google account isn't on the list yet. Try the one you were invited with." : "That account can't sign in here. Ask the person who runs it to add your email." : "That sign-in didn't work. Try again."}</div>}
        {invited && <p className="note"><b>WePosted isn&apos;t open to everyone yet</b><span>Sign in if you were invited. Everyone else can <Link className="link" href="/open-source">run it themselves</Link> today, for free.</span></p>}
        <div className="section">
          {googleEnabled && <form action={async () => { "use server"; await signIn("google", { redirectTo: "/home" }); }}><button className="btn big primary wide">Continue with Google</button></form>}
          {passwordEnabled && <form action={withPassword} className="section" style={{ gap: 12 }}><label className="field">Password<input type="password" name="password" autoComplete="current-password" required /></label><button className={`btn big wide${googleEnabled ? "" : " primary"}`}>Sign in</button></form>}
          {devLoginEnabled && <form action={async () => { "use server"; await signIn("dev", { redirectTo: "/home" }); }}><button className={`btn big wide${googleEnabled ? "" : " primary"}`}>Continue as dev user</button></form>}
          {!googleEnabled && !passwordEnabled && !devLoginEnabled && <p className="muted">No sign-in is set up on this server. Add WEPOSTED_OWNER_EMAIL and WEPOSTED_OWNER_PASSWORD, with at least 12 characters, then start it again.</p>}
        </div>
        <section className="section" style={{ gap: 16 }}><h2>What happens next</h2>
          {billingOn() ? <ol className="next"><li><b>Add your website</b><span className="muted">WePosted writes a strategy from it and checks the site. You see both before you pay.</span></li><li><b>Choose a plan</b><span className="muted">Full refund within 7 days of your first payment.</span></li><li><b>Connect your channels</b><span className="muted">Your agents draft every day, and you approve what goes out.</span></li></ol> : <ol className="next"><li><b>Say what you want</b><span className="muted">What posting is for, and the kinds of posts you like.</span></li><li><b>Add your website</b><span className="muted">WePosted reads it and drafts a strategy, and you fix what&apos;s off.</span></li><li><b>Connect a channel</b><span className="muted">Its agent writes your first week, and you approve it.</span></li></ol>}</section>
        <p className="meta">WePosted only publishes what you approve. It never sends messages or comments for you. By signing in you agree to the <Link className="link" href="/terms">terms</Link> and <Link className="link" href="/privacy">privacy policy</Link>.</p>
      </main>
    </div>
  );
}
