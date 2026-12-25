"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";
import { ConfirmButton, CopyButton, Dialog, useAction } from "./feedback";
import { date, plural } from "./format";
import type { ApprovalLink, Team, Version } from "./types";

const Upgrade = ({ what }: { what: string }) => <p className="note"><b>{what} are part of Agency</b><span>See <Link className="link" href="/settings/plan">your plan</Link> to move up.</span></p>;

export function TeamList({ team, brand, timezone }: { team: Team; brand: string; timezone: string }) {
  const [name, setName] = useState("");
  const { busy, run } = useAction();
  const router = useRouter();
  const done = () => router.refresh();
  return (
    <section className="section" style={{ gap: 16 }}>
      <div><h2>Who works on {brand}</h2><p className="muted">Teammates can write, connect channels, schedule and publish. Only the owner can invite people or delete the brand.</p></div>
      <ul className="rows">
        {team.people.map((p) => (
          <li className="row" key={p.id}>
            <span className="grow"><span style={{ fontWeight: 500 }}>{p.name ?? p.email}</span>{p.you && <span className="muted"> (you)</span>}<br /><span className="muted">{p.email}</span></span>
            {p.role === "owner" ? <span className="meta">Owner</span> : (p.you || team.owner) && <ConfirmButton title={p.you ? `Leave ${brand}?` : `Remove ${p.name ?? p.email}?`} body={p.you ? "You won't see this brand any more. Your posts stay in it." : "They lose access right away, and their API keys for this brand stop working. Their posts stay."} confirm={p.you ? "Leave" : "Remove"}
              action={async () => { await api("DELETE", `/team/members/${p.id}`); if (p.you) window.location.assign("/home"); else done(); }}>{p.you ? "Leave" : "Remove"}</ConfirmButton>}
          </li>
        ))}
        {team.invites.map((i) => (
          <li className="row" key={i.id}>
            <span className="grow"><span style={{ fontWeight: 500 }}>{i.name}</span><br /><span className="muted">Invited. The link works once, until {date(i.expiresAt, timezone)}.</span></span>
            <span className="actions"><CopyButton text={i.url}>Copy link</CopyButton><button type="button" className="btn small ghost" disabled={!!busy} onClick={() => run(i.id, async () => { await api("DELETE", `/team/invites/${i.id}`); done(); })}>Turn off</button></span>
          </li>
        ))}
      </ul>
      {!team.included ? <Upgrade what="Teammates" /> : team.owner && (
        <form className="actions" onSubmit={(e) => { e.preventDefault(); run("invite", async () => { await api("POST", "/team/invites", { name }); setName(""); done(); }); }}>
          <input aria-label="Who is it for?" placeholder="Their name" required maxLength={80} value={name} style={{ width: 220 }} onChange={(e) => setName(e.target.value)} />
          <button className="btn" disabled={!!busy || !name.trim()}>{busy === "invite" ? "Making…" : "Make an invite link"}</button>
        </form>
      )}
    </section>
  );
}

const progress = (l: ApprovalLink) => (l.approved === l.versions && l.versions ? "All approved" : [`${l.approved} of ${l.versions} approved`, ...(l.changes ? [`${plural(l.changes, "change")} asked for`] : [])].join(", "));

export function ClientLinks({ links, included, timezone }: { links: ApprovalLink[]; included: boolean; timezone: string }) {
  const router = useRouter();
  return (
    <section className="section" id="clients" style={{ gap: 16 }}>
      <div><h2>Approval links</h2><p className="muted">A client opens the link, reads each post as it will look, and approves it or asks for changes. They need no account. You still decide what gets scheduled.</p></div>
      {!included ? <Upgrade what="Approval links" /> : links.length ? (
        <ul className="rows">{links.map((l) => (
          <li className="row" key={l.id}>
            <span className="grow"><span style={{ fontWeight: 500 }}>{l.name}</span><br /><span className="muted">{progress(l)}. Works until {date(l.expiresAt, timezone)}.</span></span>
            <span className="actions"><CopyButton text={l.url}>Copy link</CopyButton><a className="btn small ghost" href={l.url} target="_blank" rel="noreferrer">Open</a>
              <ConfirmButton className="btn small ghost" title={`Turn off "${l.name}"?`} body="The link stops working right away. Answers already given stay." confirm="Turn off" action={async () => { await api("DELETE", `/approvals/${l.id}`); router.refresh(); }}>Turn off</ConfirmButton></span>
          </li>
        ))}</ul>
      ) : <p className="muted">No open links. Make one from a <Link className="link" href="/week">planned week</Link>, or from a post&apos;s menu.</p>}
    </section>
  );
}

/** Make a link for some posts and hand it over. */
export function AskClient({ postIds, title, onClose }: { postIds: string[]; title: string; onClose: () => void }) {
  const [name, setName] = useState(title.slice(0, 80));
  const [made, setMade] = useState<{ url: string } | null>(null);
  const { busy, run } = useAction();
  return (
    <Dialog title={made ? "Send this link to your client" : "Ask a client to approve"} onClose={onClose}>
      {made ? <>
        <input aria-label="Link for your client" readOnly value={made.url} onFocus={(e) => e.target.select()} />
        <p className="muted">It works for 14 days. You get a notification for each answer, and you can turn it off in Settings under Team and clients.</p>
        <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Done</button><CopyButton text={made.url} className="btn primary">Copy link</CopyButton></div>
      </> : (
        <form className="section" style={{ gap: 20 }} onSubmit={(e) => { e.preventDefault(); run("make", async () => setMade(await api<{ url: string }>("POST", "/approvals", { name, postIds }))); }}>
          <div className="field"><label htmlFor="ask-name">Title the client sees</label><input id="ask-name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <p className="muted">The link shows {plural(postIds.length, "post")} with every version. Nothing is scheduled when they approve.</p>
          <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button className="btn primary" disabled={!!busy || !name.trim()}>{busy ? "Making…" : "Make the link"}</button></div>
        </form>
      )}
    </Dialog>
  );
}

/** What the client said about this exact text. */
export function Said({ v }: { v: Pick<Version, "approval"> }) {
  if (!v.approval) return null;
  return v.approval.decision === "approved" ? <p className="ok">✓ Approved by {v.approval.by}</p> : <p className="warn"><b style={{ fontWeight: 500 }}>{v.approval.by} asked for changes:</b> {v.approval.note}</p>;
}
