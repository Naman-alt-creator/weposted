"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";
import { ConfirmButton, CopyButton, Dialog, useAction } from "./feedback";
import { date, plural } from "./format";
import type { ApprovalLink, Version } from "./types";

const progress = (l: ApprovalLink) => (l.approved === l.versions && l.versions ? "All approved" : [`${l.approved} of ${l.versions} approved`, ...(l.changes ? [`${plural(l.changes, "change")} asked for`] : [])].join(", "));

export function ApprovalLinks({ links, included, timezone }: { links: ApprovalLink[]; included: boolean; timezone: string }) {
  const router = useRouter();
  return (
    <section className="section" style={{ gap: 16 }}>
      <p className="muted">Want someone else to read a post first? They open the link, see it as it will look, and approve it or ask for changes. They need no account. You still decide what goes out.</p>
      {!included ? <p className="note"><b>Approval links are part of Pro</b><span>See <Link className="link" href="/settings/plan">your plan</Link> to move up.</span></p> : links.length ? (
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
export function AskSomeone({ postIds, title, onClose }: { postIds: string[]; title: string; onClose: () => void }) {
  const [name, setName] = useState(title.slice(0, 80));
  const [made, setMade] = useState<{ url: string } | null>(null);
  const { busy, run } = useAction();
  return (
    <Dialog title={made ? "Send them this link" : "Ask someone to approve"} onClose={onClose}>
      {made ? <>
        <input aria-label="Approval link" readOnly value={made.url} onFocus={(e) => e.target.select()} />
        <p className="muted">It works for 14 days. You get a notification for each answer, and you can turn it off in Settings under Approval links.</p>
        <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Done</button><CopyButton text={made.url} className="btn primary">Copy link</CopyButton></div>
      </> : (
        <form className="section" style={{ gap: 20 }} onSubmit={(e) => { e.preventDefault(); run("make", async () => setMade(await api<{ url: string }>("POST", "/approvals", { name, postIds }))); }}>
          <div className="field"><label htmlFor="ask-name">Title they see</label><input id="ask-name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <p className="muted">The link shows {plural(postIds.length, "post")} with every version. Nothing goes out when they approve.</p>
          <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button className="btn primary" disabled={!!busy || !name.trim()}>{busy ? "Making…" : "Make the link"}</button></div>
        </form>
      )}
    </Dialog>
  );
}

/** What the reader said about this exact text. */
export function Said({ v }: { v: Pick<Version, "approval"> }) {
  if (!v.approval) return null;
  return v.approval.decision === "approved" ? <p className="ok">✓ Approved by {v.approval.by}</p> : <p className="warn"><b style={{ fontWeight: 500 }}>{v.approval.by} asked for changes:</b> {v.approval.note}</p>;
}
