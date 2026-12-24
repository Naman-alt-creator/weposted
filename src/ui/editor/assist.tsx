"use client";
import { useState } from "react";
import { api } from "../api";
import { useAction } from "../feedback";

const ACTIONS = [["improve", "Improve"], ["shorten", "Shorten"], ["expand", "Expand"], ["rewrite", "Rewrite"], ["hooks", "Openings"], ["captions", "Captions"], ["hashtags", "Hashtags"]] as const;
type Action = (typeof ACTIONS)[number][0] | "custom";

/** The first line is the opening; the rest of the text stays. */
const withOpening = (text: string, opening: string) => { const [, ...rest] = text.split("\n"); return [opening, ...rest].join("\n"); };

/** AI suggestions for a text. Nothing changes until the person picks one. */
export function Assist({ text, platform, onUse }: { text: string; platform?: string; onUse: (text: string) => void }) {
  const [found, setFound] = useState<{ action: Action; list: string[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const [request, setRequest] = useState("");
  const { busy, run } = useAction();
  const ask = (action: Action) => run(action, async () => {
    const { suggestions } = await api<{ suggestions: string[] }>("POST", "/ai/edit", { action, text, platform, ...(action === "custom" ? { instruction: request } : {}) });
    setFound({ action, list: suggestions });
    if (action === "custom") setAsking(false);
  });
  const use = (s: string) => {
    if (!found) return;
    if (found.action === "hooks") onUse(withOpening(text, s));
    else if (found.action === "hashtags") onUse(`${text.trimEnd()}${/#\S+$/.test(text.trimEnd()) ? " " : "\n\n"}${s}`);
    else onUse(s);
    if (found.action !== "hashtags" || found.list.length < 2) setFound(null);
    else setFound({ ...found, list: found.list.filter((x) => x !== s) });
  };
  const off = !!busy || !text.trim();
  return (
    <>
      <div className="assist" role="group" aria-label="Writing help">
        {ACTIONS.map(([id, label]) => <button key={id} type="button" className="btn ghost small" disabled={off} onClick={() => ask(id)}>{busy === id ? "Working…" : label}</button>)}
        <button type="button" className="btn ghost small" disabled={off} aria-expanded={asking} onClick={() => setAsking(!asking)}>Ask for a change</button>
      </div>
      {asking && (
        <form className="inline" onSubmit={(e) => { e.preventDefault(); ask("custom"); }}>
          <input aria-label="What to change" autoFocus maxLength={2000} value={request} placeholder="Make the ending a question" onChange={(e) => setRequest(e.target.value)} />
          <button className="btn" disabled={off || !request.trim()}>{busy === "custom" ? "Working…" : "Ask"}</button>
        </form>
      )}
      {found && (
        <div className="suggest" aria-live="polite">
          <ul style={{ display: "grid", gap: 14 }}>
            {found.list.map((s) => <li key={s}><p className="prose">{s}</p><div><button type="button" className="btn small" onClick={() => use(s)}>{found.action === "hooks" ? "Use as the first line" : found.action === "hashtags" ? "Add" : "Use this"}</button></div></li>)}
            {!found.list.length && <li className="muted">No suggestions this time.</li>}
          </ul>
          <div><button type="button" className="link" onClick={() => setFound(null)}>Keep my text</button></div>
        </div>
      )}
    </>
  );
}
