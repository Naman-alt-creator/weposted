"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Confirm, ConfirmButton, useAction, useToast } from "./feedback";
import { dayText, plural } from "./format";
import { includes } from "./plan-list";
import type { Billing, PaidPlan } from "./types";

type On = Extract<Billing, { on: true }>;
const day = (iso: string) => dayText(iso.slice(0, 10));

export function PlanPage({ billing, paid, support }: { billing: On; paid?: string; support: string | null }) {
  const [b, setB] = useState(billing);
  const [waiting, setWaiting] = useState(paid !== undefined);
  const [moving, setMoving] = useState<PaidPlan | null>(null);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const nameOf = (id: string | null | undefined) => b.plans.find((p) => p.id === id)?.name ?? id;
  const update = (next: Billing) => { if (next.on) setB(next); router.refresh(); };

  // Back from the payment page. Dodo may need a moment, so look a few times.
  const started = useRef(false);
  useEffect(() => {
    if (paid === undefined || started.current) return;
    started.current = true;
    (async () => {
      for (let i = 0; i < 6; i++) {
        const next = await api<Billing>("POST", "/billing/refresh", paid ? { subscriptionId: paid } : {}).catch(() => null);
        if (next?.on) setB(next);
        if (next?.on && next.plan) { toast(`${next.plan.name} is on.`); break; }
        await new Promise((r) => setTimeout(r, 2500));
      }
      setWaiting(false);
      router.replace("/settings/plan");
      router.refresh(); // the "no plan yet" line above the page
    })();
  }, [paid, router, toast]);

  const s = b.subscription;
  const live = s && s.state !== "ended";
  const open = (path: string, body?: unknown) => run(path, async () => { window.location.assign((await api<{ url: string }>("POST", path, body)).url); await new Promise(() => {}); });
  const choose = (p: PaidPlan) => (live ? setMoving(p) : open("/billing/checkout", { plan: p.id }));
  const current = b.plans.find((p) => p.id === s?.plan);
  return (
    <>
      <h2 className="big">Plan</h2>
      {b.test && <p className="note"><b>Payments are in test mode</b>No real money moves. Use Dodo&apos;s test card.</p>}
      {waiting && <p className="note" role="status"><b>Checking your payment</b>This takes a few seconds.</p>}
      {s?.state === "unpaid" && <div className="banner failed"><div><b>Your last payment didn&apos;t go through</b><br /><span className="muted">{b.plan ? "Everything keeps working while it is tried again." : "Writing and publishing are paused until it does."} Check your card.</span></div><button type="button" className="btn small" disabled={!!busy} onClick={() => open("/billing/portal")}>Update payment method</button></div>}
      {!waiting && !b.plan && s?.state !== "unpaid" && <p className="note"><b>{s ? "Your plan has ended" : "You have no plan yet"}</b>You can look around, and draft a strategy from a link. Writing posts, connecting channels and publishing need a plan.</p>}
      {b.plan && live && (
        <section className="section" style={{ gap: 16 }}>
          <div className="between"><h2>{b.plan.name}</h2><span className="muted">{s.state === "ending" ? `Ends on ${day(s.endsAt)}` : s.nextPlan ? `${nameOf(s.nextPlan)} starts on ${day(s.endsAt)}` : `$${(current ?? b.plan).price} a month, next payment ${day(s.endsAt)}`}</span></div>
          <Usage b={b} plan={b.plan} />
          <div className="actions">
            {b.used.channels === 0 && s.state === "active" && <Link className="btn small primary" href="/channels">Connect your channels</Link>}
            <button type="button" className="btn small" disabled={!!busy} onClick={() => open("/billing/portal")}>{busy === "/billing/portal" ? "Opening…" : "Invoices and payment method"}</button>
            {s.state === "ending" ? <button type="button" className="btn small primary" disabled={!!busy} onClick={() => run("keep", async () => { update(await api<Billing>("POST", "/billing/resume")); toast(`You're keeping ${(current ?? b.plan!).name}.`); })}>Keep my plan</button>
              : <ConfirmButton className="btn small ghost" title={`Cancel ${(current ?? b.plan).name}?`} body={`It keeps working until ${day(s.endsAt)}, and you won't be charged again. After that your posts and strategy stay here, but nothing new is written or published.`} confirm="Cancel my plan" keep="Keep my plan" action={async () => update(await api<Billing>("POST", "/billing/cancel"))}>Cancel plan</ConfirmButton>}
          </div>
        </section>
      )}
      {(b.key.allowed || b.key.saved) && <OwnKey b={b} update={update} />}
      {b.plan && !live && <p className="note"><b>No limits on this account</b>Whoever runs this server set it up that way.</p>}
      <section className="section" style={{ gap: 16 }}>
        <h2>{live ? "Change plan" : "Choose a plan"}</h2>
        <div className="plans">{b.plans.map((p) => {
          const on = live && s.plan === p.id;
          return (
            <article className="card" key={p.id} aria-label={p.name}>
              <div><h3>{p.name}</h3><p className="price"><b className="num">${p.price}</b> <span className="muted">a month</span></p></div>
              <ul className="plan-points">{includes(p).map((x) => <li key={x}>{x}</li>)}</ul>
              {on && !s.nextPlan ? <button type="button" className="btn" disabled>Your plan</button>
                : <button type="button" className="btn" disabled={Boolean(busy || waiting || s?.state === "ending" || s?.state === "unpaid" || (live && s.nextPlan === p.id))} onClick={() => choose(p)}>{busy === "/billing/checkout" ? "Opening…" : on ? `Stay on ${p.name}` : live && s.nextPlan === p.id ? `Starts ${day(s.endsAt)}` : live ? `Move to ${p.name}` : `Choose ${p.name}`}</button>}
            </article>
          );
        })}</div>
        <p className="meta">Prices in US dollars, before any sales tax. Cancel any time and keep your plan until the paid month ends. Full refund if you ask within 7 days of your first payment{support && <>: <a className="link" href={`mailto:${support}`}>{support}</a></>}. Running WePosted on your own server is free and has no limits.</p>
      </section>
      {moving && (moving.id === s?.plan
        ? <Confirm title={`Stay on ${moving.name}?`} body={`${nameOf(s.nextPlan)} won't start.`} confirm={`Stay on ${moving.name}`} onClose={() => setMoving(null)} action={async () => update(await api<Billing>("POST", "/billing/plan", { plan: moving.id }))} />
        : <Confirm title={`Move to ${moving.name}?`} confirm={`Move to ${moving.name}`} onClose={() => setMoving(null)}
          body={moving.price > (current?.price ?? 0)
            ? `Your card is charged $${moving.price}, less what's left of this month on ${current?.name}. ${moving.name} starts once that's paid, usually right away. Some banks take up to two days. Your monthly allowances start again then.`
            : `${current?.name} keeps working until ${day(s!.endsAt)}. Then ${moving.name} starts at $${moving.price} a month.`}
          action={async () => { const next = await api<Billing>("POST", "/billing/plan", { plan: moving.id }); update(next); toast(next.on && next.subscription?.nextPlan ? `${moving.name} starts on ${day(next.subscription.endsAt)}.` : next.on && next.subscription?.plan !== moving.id ? `Your payment is being processed. ${moving.name} starts as soon as it goes through.` : `You're on ${moving.name}.`); }} />)}
    </>
  );
}

/** Their own OpenAI key. OpenAI bills them, so the plan's limits on AI work don't apply. */
function OwnKey({ b, update }: { b: On; update: (next: Billing) => void }) {
  const [key, setKey] = useState(""), [adding, setAdding] = useState(false);
  const { busy, run } = useAction();
  const toast = useToast();
  const { allowed, saved, hint, problem, inUse } = b.key;
  const save = (given?: string) => run("key", async () => { update(await api<Billing>("PUT", "/billing/key", given ? { key: given } : {})); setKey(""); setAdding(false); toast("Your key works. There are no limits on AI work now."); });
  return (
    <section className="section">
      <div><h2>Your own OpenAI key</h2><p className="muted">{!allowed ? "Saved, and used again when you're on Pro." : inUse ? `In use, ending in ${hint}. There are no limits on drafts, articles, replies, pictures, checks or site fixes, and OpenAI bills you for them.` : problem ? `${problem} Until it works again, you have the amounts in your plan.` : "Add one and the limits on drafts, articles, replies, pictures, checks and site fixes go away. OpenAI then bills you for what you use. The limit on X posts stays."}</p></div>
      {adding ? <form className="form narrow" onSubmit={(e) => { e.preventDefault(); save(key); }}>
        <div className="field"><label htmlFor="own-key">OpenAI key</label><input id="own-key" type="password" required minLength={20} maxLength={500} autoComplete="off" spellCheck={false} placeholder="sk-" value={key} onChange={(e) => setKey(e.target.value)} />
          <span className="help"><a className="link" href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">Make one at OpenAI</a>. We try it with a very short question, which costs you less than a cent, and store it encrypted.</span></div>
        <div className="actions"><button className="btn small primary" disabled={!!busy || !key.trim()}>{busy ? "Trying it…" : "Save key"}</button><button type="button" className="btn small ghost" disabled={!!busy} onClick={() => setAdding(false)}>Cancel</button></div>
      </form> : <div className="actions">
        {allowed && problem && <button type="button" className="btn small" disabled={!!busy} onClick={() => save()}>{busy ? "Trying it…" : "Try it again"}</button>}
        {allowed && <button type="button" className="btn small" disabled={!!busy} onClick={() => setAdding(true)}>{saved ? "Replace key" : "Add your key"}</button>}
        {saved && <ConfirmButton className="btn small ghost" title="Delete your OpenAI key?" body="WePosted goes back to the amounts in your plan. The key itself stays valid at OpenAI until you delete it there." confirm="Delete key" action={async () => update(await api<Billing>("DELETE", "/billing/key"))}>Delete key</ConfirmButton>}
      </div>}
    </section>
  );
}

function Usage({ b, plan }: { b: On; plan: PaidPlan }) {
  const rows: [string, number, number | null][] = [["AI drafts", b.used.drafts, plan.drafts], ["AI pictures", b.used.pictures, plan.pictures], ["Articles", b.used.articles, plan.articles], ["Reddit replies", b.used.replies, plan.replies], ["Questions asked by the GEO agent", b.used.questions, plan.questions], ["Checks of what your pages answer", b.used.answers, plan.answers], ["Pull requests with site fixes", b.used.fixes, plan.fixes], ["X posts", b.used.paidPosts, plan.paidPosts], ...(plan.paidLinks === 0 ? [] : [["X posts with a link", b.used.paidLinks, plan.paidLinks] as [string, number, number | null]])];
  return (
    <div className="section">
      <dl className="usage">{rows.map(([label, used, max]) => (
        <div key={label}><dt>{label}</dt><dd className="num">{max === null ? "No limit" : `${used} of ${max}`}</dd>{max !== null && <span className="bar" aria-hidden><span style={{ width: `${Math.min(100, (used / Math.max(max, 1)) * 100)}%` }} /></span>}</div>
      ))}</dl>
      <p className="meta">{plan.drafts === null ? "X posts" : "Drafts, pictures, articles, replies, questions, checks, pull requests and X posts"} start again on {day(b.month.to)}. One draft is one post with its versions for up to {plural(8, "channel")}, and rewriting it is free.</p>
    </div>
  );
}
