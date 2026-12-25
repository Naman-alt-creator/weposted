import type { Metadata } from "next";
import { currentUser, devLoginEnabled, googleEnabled, signIn } from "@/auth";
import { readInvite } from "@/core/team";
import { Mark } from "@/ui/icons";
import { JoinButton } from "@/ui/join";

export const metadata: Metadata = { title: "Join", robots: { index: false }, referrer: "no-referrer" };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invite, user] = await Promise.all([readInvite(token), currentUser()]);
  const back = { redirectTo: `/join/${encodeURIComponent(token)}` };
  return (
    <div className="door">
      <header><span className="brand"><Mark />WePosted</span></header>
      <main>
        {!invite ? <div><h1>This invite no longer works</h1><p>Each invite works once, for 7 days. Ask the person who sent it for a new one.</p></div> : <>
          <div><h1>Join {invite.brand}</h1><p>You&apos;ll write, schedule and publish posts for this brand together.</p></div>
          {user ? <JoinButton token={token} brand={invite.brand} as={user.email} /> : <div className="section">
            {googleEnabled && <form action={async () => { "use server"; await signIn("google", back); }}><button className="btn big primary wide">Continue with Google</button></form>}
            {devLoginEnabled && <form action={async () => { "use server"; await signIn("dev", back); }}><button className={`btn big wide${googleEnabled ? "" : " primary"}`}>Continue as dev user</button></form>}
          </div>}
        </>}
      </main>
    </div>
  );
}
