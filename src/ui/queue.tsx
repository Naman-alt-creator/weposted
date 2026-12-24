"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";
import { CopyButton, Dialog, useAction, useToast } from "./feedback";
import { clock, localInput, nameOf, plural, when } from "./format";
import { Glyph, Icon } from "./icons";
import { Menu } from "./menu";
import { State } from "./state";
import type { Version } from "./types";

const title = (v: Version) => nameOf({ title: v.postTitle, body: v.content.title || v.content.text || v.content.parts[0] });
const detail = (list: Version[]) => [
  list.length > 1 ? `${list.length} adapted versions` : "",
  ...list.filter((v) => v.content.parts.length > 1 && v.format === "thread").map((v) => `${plural(v.content.parts.length, "post")} on ${v.platformName}`),
  list.some((v) => v.firstComment) ? `first comment on ${list.filter((v) => v.firstComment).map((v) => v.platformName).join(" and ")}` : "",
].filter(Boolean).join(" · ");

/** One row per post and moment, with every channel it goes to then. */
export function QueueRow({ list, timezone }: { list: Version[]; timezone: string }) {
  const [moving, setMoving] = useState(false);
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const lead = list.find((v) => v.status !== "scheduled") ?? list[0];
  const at = (lead.publishedAt ?? lead.scheduledAt)!;
  const [to, setTo] = useState(localInput(at, timezone));
  const movable = list.every((v) => v.status === "scheduled");
  const send = (key: string, body: object, done: string) => run(key, async () => {
    const r = await api<{ failed: { reason: string }[] }>("POST", `/posts/${lead.postId}/schedule`, { versionIds: list.map((v) => v.id), ...body });
    r.failed.forEach((f) => toast(f.reason, true));
    if (!r.failed.length) toast(done);
    setMoving(false);
    router.refresh();
  });
  const link = `/compose/${lead.postId}?version=${lead.id}`;
  return (
    <tr>
      <td className="num" style={{ width: 80 }}>{clock(at, timezone)}</td>
      <td className="wide"><Link href={link} className="clip" style={{ display: "block", fontWeight: 500 }}>{title(lead)}</Link>{detail(list) && <span className="meta">{detail(list)}</span>}</td>
      <td style={{ width: 160 }}><span className="glyphs" role="img" aria-label={list.map((v) => v.platformName).join(", ")}>{list.map((v) => <Glyph key={v.id} id={v.platform} name={v.platformName} size="s" />)}</span></td>
      <td style={{ width: 130 }}><State status={lead.status} /></td>
      <td className="n" style={{ width: 60 }}>
        <Menu className="btn icon ghost small" align="end" name={`Actions for "${title(lead)}"`} disabled={!!busy} label={<Icon name="more" />}>
          <Link className="opt" href={link}>Open</Link>
          {lead.url && <a className="opt" href={lead.url} target="_blank" rel="noreferrer">See it on {lead.platformName}</a>}
          {movable && <button type="button" className="opt" onClick={() => setMoving(true)}>Change the time…</button>}
          {movable && <button type="button" className="opt" onClick={() => run("off", async () => { for (const v of list) await api("POST", `/versions/${v.id}/unschedule`); toast("Back in your drafts."); router.refresh(); })}>Take off the schedule</button>}
        </Menu>
        {moving && <Dialog title="Change the time" onClose={() => setMoving(false)}>
          <input type="datetime-local" aria-label={`Date and time in ${timezone}`} value={to} onChange={(e) => setTo(e.target.value)} /><p className="muted">Times are in {timezone.replaceAll("_", " ")}.</p>
          <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button type="button" className="btn primary" disabled={!!busy || !to || to === localInput(at, timezone)} onClick={() => send("move", { mode: "at", at: to }, "Moved.")}>{busy ? "Moving…" : "Move"}</button></div>
        </Dialog>}
      </td>
    </tr>
  );
}

/** A version that failed or waits for a person, with what happened and the way forward. */
export function Attention({ v, timezone }: { v: Version; timezone: string }) {
  const { busy, run } = useAction();
  const router = useRouter();
  const act = (key: string, path: string, body: object = {}) => run(key, async () => { await api("POST", `/versions/${v.id}/${path}`, body); router.refresh(); });
  const waits = v.status === "needs_action";
  const unsure = v.error?.code === "uncertain";
  const text = [v.content.title, v.content.parts.length && v.format === "thread" ? v.content.parts.join("\n\n") : v.content.text].filter(Boolean).join("\n\n");
  return (
    <div className={`banner ${waits ? "warned" : "failed"}`}>
      <div className="actions" style={{ flexWrap: "nowrap", alignItems: "flex-start", flex: "1 1 320px" }}>
        <Glyph id={v.platform} name={v.platformName} size="s" />
        <div><b>{waits ? `Publish “${title(v)}” on ${v.platformName}` : `${v.platformName} didn't publish “${title(v)}”`}</b><br /><span className="muted">{waits ? `${v.platformName} doesn't let apps publish. The finished text is ready to paste${v.scheduledAt ? `, planned for ${when(v.scheduledAt, timezone)}` : ""}.` : v.error?.message}{unsure ? ` Look at ${v.platformName} first, so it doesn't go out twice.` : ""}</span></div>
      </div>
      <div className="actions">
        {waits && <><CopyButton text={text}>Copy post</CopyButton>{v.composeUrl && <a className="btn small" href={v.composeUrl} target="_blank" rel="noreferrer">Open {v.platformName}</a>}</>}
        {(waits || unsure) && <button type="button" className="btn small" disabled={!!busy} onClick={() => act("live", "published")}>{waits ? "I published it" : "It's there"}</button>}
        <Link className="btn small" href={`/compose/${v.postId}?version=${v.id}`}>{waits ? "Open" : "Edit"}</Link>
        {!waits && <button type="button" className="btn primary small" disabled={!!busy} onClick={() => act("retry", "retry", unsure ? { notLive: true } : {})}>{busy === "retry" ? "Trying…" : unsure ? "It isn't there, retry" : "Retry"}</button>}
      </div>
    </div>
  );
}
