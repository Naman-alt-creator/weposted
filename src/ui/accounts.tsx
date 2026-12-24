"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";
import { ConfirmButton, Dialog, useAction, useToast } from "./feedback";
import { Glyph } from "./icons";
import type { Account, PlatformInfo, Platforms } from "./types";

type Connected = { status: "sign_in"; url: string } | { status: "connected"; account: Account };

export function Accounts({ accounts, platforms, sandbox }: { accounts: Account[] } & Platforms) {
  const [asking, setAsking] = useState<PlatformInfo | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();

  const connect = (p: PlatformInfo, fields: Record<string, string> = {}) => run(p.id, async () => {
    const r = await api<Connected>("POST", "/accounts/connect", { platform: p.id, fields });
    if (r.status === "sign_in") { window.location.assign(r.url); return; }
    setAsking(null);
    toast(`${p.name} is connected.`);
    router.refresh();
  });
  const start = (p: PlatformInfo) => { if (p.connect.fields.length) { setAnswers({}); setAsking(p); } else connect(p); };

  return (
    <>
      <ul className="rows">
        {platforms.map((p) => {
          const mine = accounts.filter((a) => a.platform === p.id);
          return (
            <li key={p.id}>
              <div className="row">
                <Glyph id={p.id} name={p.name} />
                <div className="grow">
                  <h3>{p.name}</h3>
                  {!mine.length && <p className="muted">{!p.connect.available ? "Not set up on this server yet." : p.publishing === "assisted" ? "WePosted prepares the post. You publish it." : "Not connected."}</p>}
                </div>
                <div className="actions">
                  {sandbox && <button className="btn ghost small" disabled={!!busy} onClick={() => run(`s-${p.id}`, async () => { await api("POST", "/accounts/sandbox", { platform: p.id }); router.refresh(); })}>Add test account</button>}
                  {p.connect.available && <button className="btn small" disabled={!!busy} onClick={() => start(p)}>{busy === p.id ? "Opening…" : mine.length ? "Add another" : "Connect"}</button>}
                </div>
              </div>
              {mine.map((a) => (
                <div className="row" key={a.id} style={{ paddingLeft: 40, paddingTop: 0 }}>
                  <span className="grow clip">{a.handle}{a.sandbox && <span className="muted"> (test account, publishes nothing)</span>}</span>
                  {a.status === "expired" && <button className="link" disabled={!!busy} onClick={() => start(p)}>Reconnect</button>}
                  <ConfirmButton title={`Disconnect ${a.handle}?`} body={`WePosted deletes its access to this ${p.name} account. Posts scheduled for it go back to drafts. Anything already published stays up.`} confirm="Disconnect" action={async () => { await api("DELETE", `/accounts/${a.id}`); router.refresh(); }}>Disconnect</ConfirmButton>
                </div>
              ))}
            </li>
          );
        })}
      </ul>
      {asking && (
        <Dialog title={`Connect ${asking.name}`} onClose={() => setAsking(null)}>
          <form style={{ display: "grid", gap: 20 }} onSubmit={(e) => { e.preventDefault(); connect(asking, answers); }}>
            {asking.connect.fields.map((f) => (
              <div className="field" key={f.key}>
                <label htmlFor={`c-${f.key}`}>{f.label}</label>
                <input id={`c-${f.key}`} required type={f.secret ? "password" : "text"} autoComplete="off" placeholder={f.placeholder} value={answers[f.key] ?? ""} onChange={(e) => setAnswers({ ...answers, [f.key]: e.target.value })} />
                {f.help && <span className="help">{f.help}</span>}
              </div>
            ))}
            <div className="foot"><button type="button" className="btn" onClick={() => setAsking(null)}>Cancel</button><button className="btn primary" disabled={!!busy}>{busy ? "Connecting…" : "Connect"}</button></div>
          </form>
        </Dialog>
      )}
    </>
  );
}

/** After signing in to an account with several places to post, such as pages or channels. */
export function ChooseDestinations({ state, platformName, destinations }: { state: string; platformName: string; destinations: { id: string; handle: string; name: string }[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const { busy, run } = useAction();
  const router = useRouter();
  const done = () => router.replace("/settings");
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
