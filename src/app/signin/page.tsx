import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { currentUser, devLoginEnabled, googleEnabled, passwordEnabled, signIn } from "@/auth";
import { hosted, openToAll } from "@/core/access";
import { billingOn } from "@/core/plans";
import { PLATFORMS } from "@/platforms";
import { AgentTile, Glyph, Mark, ORGANIC } from "@/ui/icons";
import { KeepIdea } from "@/ui/keep-idea";
import { Forget } from "@/ui/remember";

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
  const first = googleEnabled ? "" : " primary"; // Google's own button leads when there is one
  return (
    <div className="door welcome out">
      <KeepIdea /><Forget />
      <header><a href="/" className="brand"><Mark />WePosted</a></header>
      <main className="arrive">
        <div><h1>WePosted, that does social and organic marketing for you</h1><p>{billingOn() ? "Add your website and see your strategy and site check before you pay." : "Add your website and your agents start drafting."} Nothing goes out without your yes.</p></div>
        {error && <div className="banner failed" role="alert">{error === "password" ? "That password isn't right, or it was tried too often. Check it, or wait a minute." : error === "AccessDenied" ? invited ? "That Google account isn't on the list yet. Try the one you were invited with." : "That account can't sign in here. Ask the person who runs it to add your email." : "That sign-in didn't work. Try again."}</div>}
        <div className="ways">
          {googleEnabled && <form action={async () => { "use server"; await signIn("google", { redirectTo: "/home" }); }}><button className="btn big primary wide"><img src="/google/g.svg" width={18} height={18} alt="" />Continue with Google</button></form>}
          {passwordEnabled && <form action={withPassword} className="section" style={{ gap: 12 }}><label className="field">Password<input type="password" name="password" autoComplete="current-password" required /></label><button className={`btn big wide${first}`}>Sign in</button></form>}
          {devLoginEnabled && <form action={async () => { "use server"; await signIn("dev", { redirectTo: "/home" }); }}><button className={`btn big wide${first}`}>Continue as dev user</button></form>}
          {!googleEnabled && !passwordEnabled && !devLoginEnabled && <p className="muted">No sign-in is set up on this server. Add WEPOSTED_OWNER_EMAIL and WEPOSTED_OWNER_PASSWORD, with at least 12 characters, then start it again.</p>}
          <p className="meta">{googleEnabled && !invited && "New here? The same button makes your account. "}By signing in you agree to the <Link className="link" href="/terms">terms</Link> and <Link className="link" href="/privacy">privacy policy</Link>.</p>
        </div>
        {invited && <p className="muted">WePosted isn&apos;t open to everyone yet. Sign in if you were invited, or <Link className="link" href="/open-source">run it yourself</Link> today, for free.</p>}
      </main>
      <footer><h2>Your agents</h2><ul>{PLATFORMS.map((p) => <li key={p.id}><Glyph id={p.id} name={p.name} size="s" />{p.name.replace(/ Pages$/, "")}</li>)}{ORGANIC.map(([id, name]) => <li key={id}><AgentTile id={id} size="s" />{name.replace(/ agent$/, "")}</li>)}</ul></footer>
    </div>
  );
}
