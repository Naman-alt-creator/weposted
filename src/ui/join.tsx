"use client";
import { api } from "./api";
import { useAction } from "./feedback";

export function JoinButton({ token, brand, as }: { token: string; brand: string; as: string }) {
  const { busy, run } = useAction();
  return (
    <div className="section">
      <button type="button" className="btn big primary wide" disabled={!!busy} onClick={() => run("join", async () => { await api("POST", "/team/join", { token }); window.location.assign("/home"); await new Promise(() => {}); })}>{busy ? "Joining…" : `Join ${brand}`}</button>
      <p className="meta">Signed in as {as}.</p>
    </div>
  );
}
