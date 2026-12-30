"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";
import { ConfirmButton, CopyButton, Dialog, useAction } from "./feedback";
import { date } from "./format";
import { agentAt } from "@/core/ai-agents";
import { Icon } from "./icons";
import type { ApiKey } from "./types";

const SCOPES = [["write", "Write", "Create and edit drafts, use writing help, upload files"], ["publish", "Publish", "Schedule and publish posts. Only for tools you trust to post for you"]] as const;

/** AI agents that signed in through the browser. */
export function ConnectedAgents({ list, timezone }: { list: ApiKey[]; timezone: string }) {
  const router = useRouter();
  return (
    <ul className="rows">{list.map((k) => {
      const known = agentAt(k.sentTo!), may = [k.scopes.includes("write") ? "look and write drafts" : "look", ...(k.scopes.includes("publish") ? ["publish"] : [])].join(", and ");
      return (
        <li className="row" key={k.id}>
          {known ? <img src={`/agents/${known.logo}`} width={32} height={32} alt="" /> : <span className="muted" style={{ width: 32, display: "grid", placeItems: "center" }}><Icon name="plug" /></span>}
          <span className="grow"><span style={{ fontWeight: 500 }}>{k.name}</span><br /><span className="muted">On {k.sentTo}. It may {may}. {k.lastUsedAt ? `Last used ${date(k.lastUsedAt, timezone)}.` : "Not used yet."}</span></span>
          <ConfirmButton title={`Disconnect ${k.name}?`} body="It can't use WePosted any more, starting now. Drafts it made stay. To bring it back, connect it again." confirm="Disconnect" action={async () => { await api("DELETE", `/keys/${k.id}`); router.refresh(); }}>Disconnect</ConfirmButton>
        </li>
      );
    })}</ul>
  );
}

export function Keys({ keys, timezone }: { keys: ApiKey[]; timezone: string }) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["write"]);
  const [made, setMade] = useState<string | null>(null);
  const { busy, run } = useAction();
  const router = useRouter();
  return (
    <>
      {keys.length > 0 && (
        <ul className="rows">{keys.map((k) => (
          <li className="row" key={k.id}>
            <span className="grow"><span style={{ fontWeight: 500 }}>{k.name}</span><br /><span className="muted">Can {k.scopes.join(", ")}. {k.lastUsedAt ? `Last used ${date(k.lastUsedAt, timezone)}.` : "Never used."}</span></span>
            <span className="meta">{k.prefix}…</span>
            <ConfirmButton title={`Turn off "${k.name}"?`} body="Anything using this key stops working immediately. This can't be undone." confirm="Turn off key" action={async () => { await api("DELETE", `/keys/${k.id}`); router.refresh(); }}>Turn off</ConfirmButton>
          </li>
        ))}</ul>
      )}
      <form className="form" onSubmit={(e) => { e.preventDefault(); run("make", async () => { const r = await api<{ key: string }>("POST", "/keys", { name, scopes: ["read", ...scopes] }); setMade(r.key); setName(""); router.refresh(); }); }}>
        <div className="field"><label htmlFor="key-name">Name for a new key</label><input id="key-name" required maxLength={80} value={name} placeholder="My laptop" onChange={(e) => setName(e.target.value)} /></div>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend style={{ fontWeight: 500, padding: 0, marginBottom: 6 }}>What it can do</legend>
          <label className="check"><input type="checkbox" checked disabled /><span>Read <span className="muted">Look at anything in this workspace</span></span></label>
          {SCOPES.map(([id, label, text]) => <label className="check" key={id}><input type="checkbox" checked={scopes.includes(id)} onChange={(e) => setScopes(e.target.checked ? [...scopes, id] : scopes.filter((s) => s !== id))} /><span>{label} <span className="muted">{text}</span></span></label>)}
        </fieldset>
        <div><button className="btn primary" disabled={!!busy || !name.trim()}>{busy ? "Creating…" : "Create key"}</button></div>
      </form>
      {made && (
        <Dialog title="Copy your key now" onClose={() => setMade(null)}>
          <p className="muted">WePosted doesn&apos;t keep a copy, so you won&apos;t see it again.</p>
          <code className="terminal">{made}</code>
          <div className="foot"><CopyButton text={made} className="btn">Copy key</CopyButton><button className="btn primary" onClick={() => setMade(null)}>Done</button></div>
        </Dialog>
      )}
    </>
  );
}
