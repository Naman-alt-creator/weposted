import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser, devLoginEnabled, googleEnabled, signIn } from "@/auth";
import { Mark } from "@/ui/icons";
import { KeepIdea } from "@/ui/keep-idea";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentUser()) redirect("/");
  const { error } = await searchParams;
  return (
    <div className="door">
      <KeepIdea />
      <header className="top"><span className="wordmark"><Mark /> Cadence</span></header>
      <main>
        <h1 className="display">Write it once.<br />Post it everywhere.</h1>
        <p className="prose">Cadence turns one post into a version that fits each platform, in your voice. You check every version before it goes out.</p>
        {error && <p className="alert" role="alert" style={{ marginBottom: 16 }}>{error === "AccessDenied" ? "That account can't use this Cadence. Ask the person who runs it to add your email." : "That sign-in didn't work. Try again."}</p>}
        <div className="actions">
          {googleEnabled && <form action={async () => { "use server"; await signIn("google", { redirectTo: "/" }); }}><button className="btn primary">Continue with Google</button></form>}
          {devLoginEnabled && <form action={async () => { "use server"; await signIn("dev", { redirectTo: "/" }); }}><button className={`btn ${googleEnabled ? "" : "primary"}`}>Continue as dev user</button></form>}
        </div>
        {!googleEnabled && !devLoginEnabled && <p className="muted">No sign-in method is set up on this server. Add AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET.</p>}
      </main>
    </div>
  );
}
