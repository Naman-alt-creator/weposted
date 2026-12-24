"use client";
import { useRouter } from "next/navigation";
import { api } from "./api";
import { ConfirmButton, useAction } from "./feedback";

/** Use a post again, or delete it. */
export function PostMenu({ id, title, after }: { id: string; title: string; after?: string }) {
  const { busy, run } = useAction();
  const router = useRouter();
  return (
    <span className="actions" style={{ gap: 0 }}>
      <button className="btn ghost small" disabled={!!busy} onClick={() => run("copy", async () => { const p = await api<{ id: string }>("POST", `/posts/${id}/duplicate`); router.push(`/create/${p.id}`); })}>Use again</button>
      <ConfirmButton title={`Delete "${title.slice(0, 60)}"?`} body="This deletes the post, its versions and their numbers from WePosted. Scheduled versions won't go out. Anything already published stays up on the platforms." confirm="Delete" action={async () => { await api("DELETE", `/posts/${id}`); if (after) router.push(after); router.refresh(); }}>Delete</ConfirmButton>
    </span>
  );
}
