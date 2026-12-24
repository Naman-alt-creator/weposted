"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "./api";
import { useAction } from "./feedback";
import { takeIdea } from "./idea";

/** Begin a post, either from an idea the AI writes up or from the person's own words. */
export function Start({ on }: { on?: string }) {
  const [text, setText] = useState("");
  const [length, setLength] = useState("medium");
  useEffect(() => { const idea = takeIdea(); if (idea) setText(idea); }, []);
  const { busy, run } = useAction();
  const router = useRouter();
  const open = (post: { title?: string; body?: string }) => api<{ id: string }>("POST", "/posts", post).then((p) => router.push(`/create/${p.id}${on ? `?on=${on}` : ""}`));
  return (
    <form className="start" onSubmit={(e) => { e.preventDefault(); run("write", async () => open(await api("POST", "/ai/generate", { prompt: text, length }))); }}>
      <label className="sr" htmlFor="idea">Your idea, notes or finished text</label>
      <textarea id="idea" value={text} onChange={(e) => setText(e.target.value)} maxLength={20000} placeholder="An idea, rough notes, or something you've already written" />
      <div className="bar">
        <label className="actions"><span className="muted">Length</span>
          <select value={length} onChange={(e) => setLength(e.target.value)}><option value="short">Short</option><option value="medium">Medium</option><option value="long">Long</option></select>
        </label>
        <div className="actions">
          <button type="button" className="btn" disabled={!!busy} onClick={() => run("own", () => open({ body: text }))}>{text.trim() ? "Use my text as it is" : "Start blank"}</button>
          <button className="btn primary" disabled={!!busy || text.trim().length < 3}>{busy === "write" ? "Writing…" : "Write it for me"}</button>
        </div>
      </div>
    </form>
  );
}
