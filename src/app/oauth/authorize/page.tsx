// Where an AI agent sends someone who wants to use WePosted from it. They choose the brand and what it may do.
import type { Metadata } from "next";
import { currentUser, devLoginEnabled, googleEnabled, signIn } from "@/auth";
import { brandsFor, placeOf, readRequest, refused } from "@/core/agent-access";
import { agentAt } from "@/core/ai-agents";
import { Icon, Mark } from "@/ui/icons";

// The address holds what the agent sent, so it is never passed on to another site.
export const metadata: Metadata = { title: "Let an agent in", robots: { index: false }, referrer: "same-origin" };

const MAY: Record<string, [string, string]> = {
  read: ["Look", "Your strategy, drafts, calendar and results"],
  write: ["Write", "Make and change drafts, and use writing help"],
  publish: ["Publish", "Schedule posts and send them out without you opening WePosted"],
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams, q = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const asked = readRequest(q), user = await currentUser();
  if (refused(asked)) return (
    <Door><div><h1>This connection can’t start</h1><p>{asked.redirect ? "The agent didn’t ask in a way WePosted accepts." : asked.message}</p></div>
      {asked.redirect && <><p className="muted">{asked.message}</p><div className="foot"><a className="btn" href={asked.redirect} rel="noreferrer">Go back</a></div></>}</Door>
  );
  const place = placeOf(asked.redirect), known = agentAt(place), local = place === "this computer", { name } = asked.client;
  const here = `/oauth/authorize?${new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => e[1] !== undefined))}`;
  const brands = user ? await brandsFor(user.id) : [];
  return (
    <Door>
      <div className="let"><span className="let-who">{known ? <img src={`/agents/${known.logo}`} width={44} height={44} alt="" /> : <span><Icon name="plug" size={22} /></span>}<span><Mark /></span></span>
        <h1>Let {name} use WePosted?</h1>
        <p>{local ? "You’ll go back to an app on this computer." : <>You’ll go back to <b>{place}</b>.</>} {!known && !local && "We don’t know this address, and the name comes from the agent itself. "}Only allow it if you just asked for this.</p></div>
      {!user ? <div className="section">
        {googleEnabled && <form action={async () => { "use server"; await signIn("google", { redirectTo: here }); }}><button className="btn big primary wide">Continue with Google</button></form>}
        {devLoginEnabled && <form action={async () => { "use server"; await signIn("dev", { redirectTo: here }); }}><button className={`btn big wide${googleEnabled ? "" : " primary"}`}>Continue as dev user</button></form>}
        <p className="meta">Sign in first. {name} never sees your password.</p>
      </div> : !brands.length ? <div className="section"><p>You don’t have a brand in WePosted yet. Set one up, then connect {name} again.</p><div><a className="btn primary" href="/onboarding">Set up your brand</a></div></div> : (
        <form className="form" method="post" action="/oauth/allow">
          {Object.entries(q).map(([k, v]) => v !== undefined && <input key={k} type="hidden" name={k} value={v} />)}
          {brands.length > 1 ? <div className="field"><label htmlFor="brand">Brand</label><select id="brand" name="brand" defaultValue={brands[0].id}>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
            : <p>For <b>{brands[0].name}</b><input type="hidden" name="brand" value={brands[0].id} /></p>}
          <fieldset className="let-may"><legend>What it may do</legend>
            {asked.scopes.map((s) => <label className="check" key={s}><input type="checkbox" name="may" value={s} defaultChecked={s !== "publish"} disabled={s === "read"} /><span><b>{MAY[s][0]}</b><small>{MAY[s][1]}</small></span></label>)}
          </fieldset>
          <p className="muted">It can’t connect channels, invite people, see your plan or make keys. You can disconnect it any time in Settings, under Developer.</p>
          <div className="foot"><button className="btn big" name="answer" value="no">Cancel</button><button className="btn big primary" name="answer" value="yes">Allow</button></div>
          <p className="meta">Signed in as {user.email}.</p>
        </form>
      )}
    </Door>
  );
}

const Door = ({ children }: { children: React.ReactNode }) => <div className="door"><header><a href="/" className="brand"><Mark />WePosted</a></header><main>{children}</main></div>;
