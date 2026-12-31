"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";
import { Confirm, useAction } from "./feedback";
import { Icon } from "./icons";
import { Menu } from "./menu";
import { AskSomeone } from "./approval-links";

/** Use a post again, or delete it. */
export function PostMenu({ id, title, after, small }: { id: string; title: string; after?: string; small?: boolean }) {
  const { busy, run } = useAction();
  const [deleting, setDeleting] = useState(false);
  const [asking, setAsking] = useState(false);
  const router = useRouter();
  return (
    <>
      <Menu className={`btn icon ghost${small ? " small" : ""}`} align="end" name={`More for "${title.slice(0, 60)}"`} label={<Icon name="more" />} disabled={!!busy}>
        <button type="button" className="opt" onClick={() => run("copy", async () => { const p = await api<{ id: string }>("POST", `/posts/${id}/duplicate`); if (location.pathname.startsWith("/compose")) location.assign(`/compose/${p.id}`); /* already in the post window */ else router.push(`/compose/${p.id}`); })}>Use again as a new draft</button>
        <button type="button" className="opt for-approval" onClick={() => setAsking(true)}>Ask someone to approve…</button>
        <button type="button" className="opt err" onClick={() => setDeleting(true)}>Delete…</button>
      </Menu>
      {asking && <AskSomeone postIds={[id]} title={title} onClose={() => setAsking(false)} />}
      {deleting && <Confirm title={`Delete "${title.slice(0, 60)}"?`} body="This deletes the post, its versions and their numbers from WePosted. Approved versions won't go out. Anything already published stays up on the platforms." confirm="Delete" onClose={() => setDeleting(false)} action={async () => { await api("DELETE", `/posts/${id}`); if (after) router.push(after); router.refresh(); }} />}
    </>
  );
}
