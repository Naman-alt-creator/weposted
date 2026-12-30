"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Confirm, CopyButton, Dialog, useAction, useToast } from "./feedback";
import { plural } from "./format";
import { Head } from "./head";
import { Glyph, Icon } from "./icons";
import { Instructions } from "./instructions";
import { Menu } from "./menu";
import type { Account, PlatformInfo, Platforms } from "./types";

type Connected = { status: "sign_in"; url: string } | { status: "connected"; account: Account };

const daysLeft = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86400_000));
const inDays = (iso: string) => (daysLeft(iso) < 1 ? "today" : `in ${plural(daysLeft(iso), "day")}`);

// Someone sent away to a platform's sign-in during setup comes back to setup, not to Channels.
const SETUP = "weposted:setup";
const inSetup = () => { try { return sessionStorage.getItem(SETUP) === "1"; } catch { return false; } };
const setSetup = (on: boolean) => { try { if (on) sessionStorage.setItem(SETUP, "1"); else sessionStorage.removeItem(SETUP); } catch { /* storage is blocked: they land on Channels */ } };

/** Connecting an account: straight to the platform's sign-in, or a short form for platforms that need an address or key. */
function useConnect(setup = false) {
  const [asking, setAsking] = useState<PlatformInfo | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const [own, setOwn] = useState<PlatformInfo | null>(null);
  const [keys, setKeys] = useState({ clientId: "", clientSecret: "" });
  const connect = (p: PlatformInfo, fields: Record<string, string> = {}, ownApp?: typeof keys) => run(p.id, async () => {
    const r = await api<Connected>("POST", "/accounts/connect", { platform: p.id, fields, ownApp });
    if (r.status === "sign_in") { setSetup(setup); window.location.assign(r.url); return; }
    setAsking(null);
    toast(`${p.name} is connected.`);
    router.refresh();
  });
  const startOwn = (p: PlatformInfo) => { setKeys({ clientId: "", clientSecret: "" }); setOwn(p); };
  const start = (p: PlatformInfo) => { if (p.connect.ownApp?.needed) startOwn(p); else if (p.connect.fields.length) { setAnswers({}); setAsking(p); } else connect(p); };
  const app = own?.connect.ownApp;
  const dialog = own && app ? (
    <Dialog title={`Connect with your own ${own.name} app`} onClose={() => setOwn(null)}>
      <form className="section" style={{ gap: 20 }} onSubmit={(e) => { e.preventDefault(); connect(own, {}, keys); }}>
        <p className="muted">{app.help} <a className="link" href={app.url} target="_blank" rel="noreferrer">Open the portal</a></p>
        <div className="field"><span className="label">Callback address to give the app</span><code className="terminal">{app.callback}</code><div><CopyButton text={app.callback}>Copy address</CopyButton></div></div>
        <div className="field"><label htmlFor="own-id">Client ID</label><input id="own-id" required autoComplete="off" value={keys.clientId} onChange={(e) => setKeys({ ...keys, clientId: e.target.value })} /></div>
        <div className="field"><label htmlFor="own-secret">Client secret</label><input id="own-secret" type="password" required autoComplete="off" value={keys.clientSecret} onChange={(e) => setKeys({ ...keys, clientSecret: e.target.value })} /><span className="help">Stored encrypted, and used only for this account.</span></div>
        <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button className="btn primary" disabled={!!busy}>{busy ? "Opening…" : "Sign in"}</button></div>
      </form>
    </Dialog>
  ) : asking && (
    <Dialog title={`Connect ${asking.name}`} onClose={() => setAsking(null)}>
      <form className="section" style={{ gap: 20 }} onSubmit={(e) => { e.preventDefault(); connect(asking, answers); }}>
        {asking.connect.fields.map((f) => (
          <div className="field" key={f.key}>
            <label htmlFor={`c-${f.key}`}>{f.label}{f.optional && <span className="muted"> (optional)</span>}</label>
            <input id={`c-${f.key}`} required={!f.optional} type={f.secret ? "password" : "text"} autoComplete="off" placeholder={f.placeholder} value={answers[f.key] ?? ""} onChange={(e) => setAnswers({ ...answers, [f.key]: e.target.value })} />
            {(f.help || f.link) && <span className="help">{f.help} {f.link && <a className="link" href={f.link.url} target="_blank" rel="noreferrer">{f.link.label}</a>}</span>}
          </div>
        ))}
        <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button className="btn primary" disabled={!!busy}>{busy ? "Connecting…" : "Connect"}</button></div>
      </form>
    </Dialog>
  );
  return { start, startOwn, dialog, busy, run };
}

const how = (p: PlatformInfo) => (p.publishing === "assisted" ? "You paste it" : p.connect.type === "sign_in" ? "Sign in" : "Key or address");

/** Every channel WePosted knows: the main ones in order, the rest behind them. The ones this server can't offer yet are kept apart and closed. */
function ChannelList({ accounts, platforms, sandbox, busy, start, startOwn, run, search }: { accounts: Account[]; busy: string | null; search?: React.Ref<HTMLInputElement> } & Platforms & Pick<ReturnType<typeof useConnect>, "start" | "startOwn" | "run">) {
  const [find, setFind] = useState("");
  const router = useRouter();
  const wanted = find.trim().toLowerCase();
  const found = platforms.filter((p) => p.name.toLowerCase().includes(wanted));
  const ready = found.filter((p) => p.connect.available), later = found.filter((p) => !p.connect.available);
  // One of the others that is already in use stays in sight.
  const near = ready.filter((p) => p.main || p.connected), far = ready.filter((p) => !p.main && !p.connected);
  const test = (p: PlatformInfo) => sandbox && <button type="button" className="btn ghost small" disabled={!!busy} onClick={() => run(`s-${p.id}`, async () => { await api("POST", "/accounts/sandbox", { platform: p.id }); router.refresh(); })}>Test</button>;
  const list = (some: PlatformInfo[]) => <ul className="channels">{some.map((p) => {
    const mine = accounts.filter((a) => a.platform === p.id);
    return <li key={p.id}><Glyph id={p.id} name={p.name} size="l" /><span className="grow"><span className="name">{p.name}</span><span className={mine.length ? "meta ok" : "meta"}>{mine.length ? "✓ Connected" : how(p)}</span>
    {p.connect.ownApp && !p.connect.ownApp.needed && <button type="button" className="link quiet" disabled={!!busy} onClick={() => startOwn(p)}>Use your own app</button>}</span>
    {test(p)}<button type="button" className="btn small" aria-label={`${mine.length ? "Add another" : "Connect"} ${p.name}`} disabled={!!busy} onClick={() => start(p)}>{busy === p.id ? "Opening…" : mine.length ? "Add" : "Connect"}</button></li>;
  })}</ul>;
  return (
    <div className="section" style={{ gap: 20 }}>
      <input ref={search} type="search" aria-label="Find a channel" placeholder="Find a channel" value={find} onChange={(e) => setFind(e.target.value)} />
      {near.length > 0 && list(near)}
      {far.length > 0 && <details open={Boolean(wanted) || undefined} className="later"><summary>{plural(far.length, "more channel")}</summary>{list(far)}</details>}
      {!found.length && <p className="muted">No channel matches &quot;{find.trim()}&quot;. A webhook can send your posts to any other app.</p>}
      {later.length > 0 && <details open={Boolean(wanted) || undefined} className="later"><summary>{plural(later.length, "channel")} not set up yet</summary>
        <p className="meta">These networks want whoever runs WePosted to register an app with them first, and some review it. Until then nobody can connect here.</p>
        <ul className="channels">{later.map((p) => <li key={p.id}><Glyph id={p.id} name={p.name} size="l" /><span className="grow name">{p.name}</span>{test(p)}</li>)}</ul></details>}
    </div>
  );
}

/** The channel list during setup. */
export function Connect({ accounts, platforms, sandbox }: { accounts: Account[] } & Platforms) {
  const { dialog, ...connect } = useConnect(true);
  return <><ChannelList {...{ accounts, platforms, sandbox }} {...connect} />{dialog}</>;
}

export function Accounts({ accounts, platforms, sandbox, returning, children }: { accounts: Account[]; returning: boolean; children?: React.ReactNode } & Platforms) {
  const [telling, setTelling] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<Account | null>(null);
  const { start, startOwn, dialog, busy, run } = useConnect();
  const router = useRouter();
  useEffect(() => { if (returning && inSetup()) { setSetup(false); router.replace("/onboarding?step=channels"); } }, [returning, router]);
  const info = (id: string) => platforms.find((p) => p.id === id);
  const search = useRef<HTMLInputElement>(null);
  const ending = accounts.filter((a) => a.status === "expired" || (a.endsAt && daysLeft(a.endsAt) <= 7));

  return (
    <>
      <Head title="Channels" meta={`${accounts.length} connected`}>
        <button type="button" className="btn primary" onClick={() => search.current?.focus()}><Icon name="plus" size={16} />Connect channel</button>
      </Head>
      <div className="page mid">
        {children}
        {ending.map((a) => (
          <div className={`banner ${a.status === "expired" ? "failed" : "warned"}`} key={a.id}>
            <div className="actions"><Glyph id={a.platform} name={info(a.platform)?.name ?? a.platform} size="s" /><span><b>{info(a.platform)?.name} {a.status === "expired" ? "needs reconnecting" : `access ends ${inDays(a.endsAt!)}`}</b><br /><span className="muted">{a.handle}. Reconnect so its scheduled posts keep going out.</span></span></div>
            <button type="button" className="btn primary" disabled={!!busy} onClick={() => start(info(a.platform)!)}>Reconnect</button>
          </div>
        ))}
        {accounts.length ? (
          <div className="table list"><table aria-label="Connected channels">
            <thead><tr><th>Account</th><th>Status</th><th>Publishing</th><th>First comment</th><th>Analytics</th><th><span className="sr">Actions</span></th></tr></thead>
            <tbody>{accounts.map((a) => {
              const p = info(a.platform);
              return (
                <tr key={a.id}>
                  <td className="wide"><span className="actions" style={{ flexWrap: "nowrap" }}><Glyph id={a.platform} name={p?.name ?? a.platform} size="l" /><span><span style={{ fontWeight: 500 }}>{a.name || a.handle}</span><br /><span className="meta">{a.handle}{a.sandbox ? " · test account, publishes nothing" : a.ownApp ? " · through your own app" : ""}</span></span></span></td>
                  <td>{a.status === "expired" ? <span className="err state">● Reconnect</span> : a.endsAt && daysLeft(a.endsAt) <= 7 ? <span className="warn state">◐ Ends {inDays(a.endsAt)}</span> : <span className="ok state">● Connected</span>}</td>
                  <td data-label="Publishing">{p?.publishing === "assisted" ? "Reminder + copy" : "Automatic"}</td><td data-label="First comment">{p?.firstComment ? "Yes" : <span className="muted">No</span>}</td><td data-label="Analytics">{p?.metrics.length ? "Yes" : <span className="muted">Not shared</span>}</td>
                  <td className="n"><Menu className="btn icon ghost small" align="end" name={`Actions for ${a.handle}`} label={<Icon name="more" />}>
                    <button type="button" className="opt" onClick={() => setTelling(a.platform)}>Give instructions</button>
                    {p?.connect.available && <button type="button" className="opt" onClick={() => start(p)}>Reconnect</button>}
                    <button type="button" className="opt err" onClick={() => setLeaving(a)}>Disconnect…</button>
                  </Menu></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        ) : <div className="empty"><b>No channels yet</b><p>Connect the accounts you post from. You can write without them, but WePosted needs one before it can publish.</p></div>}
        <p className="meta">What each channel supports depends on its own rules for apps.{platforms.some((p) => p.publishing === "assisted") && " Where WePosted can't publish for you, it reminds you with the text ready to paste."}</p>
        <section className="section"><h2>{accounts.length ? "Add a channel" : "Connect a channel"}</h2>
          <ChannelList {...{ accounts, platforms, sandbox, busy, start, startOwn, run, search }} />
        </section>
      </div>
      {telling && <Instructions key={telling} platform={telling} platformName={info(telling)?.name ?? telling} onClose={() => setTelling(null)} />}
      {leaving && <Confirm title={`Disconnect ${leaving.handle}?`} body={`WePosted deletes its access to this ${info(leaving.platform)?.name} account. Posts scheduled for it go back to drafts. Anything already published stays up.`} confirm="Disconnect" onClose={() => setLeaving(null)} action={async () => { await api("DELETE", `/accounts/${leaving.id}`); router.refresh(); }} />}
      {dialog}
    </>
  );
}

/** After signing in to an account with several places to post, such as pages or channels. */
export function ChooseDestinations({ state, platformName, destinations }: { state: string; platformName: string; destinations: { id: string; handle: string; name: string }[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const { busy, run } = useAction();
  const router = useRouter();
  const done = () => { const setup = inSetup(); setSetup(false); router.replace(setup ? "/onboarding?step=channels" : "/channels"); };
  return (
    <Dialog title={`Where on ${platformName} do you post?`} onClose={done}>
      <div>{destinations.map((d) => (
        <label className="check" key={d.id}><input type="checkbox" checked={picked.includes(d.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, d.id] : picked.filter((x) => x !== d.id))} /><span>{d.name} <span className="muted">{d.handle}</span></span></label>
      ))}</div>
      <div className="foot"><button className="btn" onClick={done}>Cancel</button>
        <button className="btn primary" disabled={!!busy || !picked.length} onClick={() => run("choose", async () => { await api("POST", `/accounts/choose/${state}`, { ids: picked }); done(); router.refresh(); })}>{busy ? "Connecting…" : "Connect"}</button></div>
    </Dialog>
  );
}
