"use client";
import { useState } from "react";
import { api } from "../api";
import { useAction } from "../feedback";
import { Icon } from "../icons";
import { Menu } from "../menu";
import { Ideas } from "./ideas";

type Action = "improve" | "shorten" | "expand" | "rewrite" | "tone" | "hook" | "grammar" | "hooks" | "captions" | "hashtags" | "custom";
const FIRST: [Action, string][] = [["rewrite", "Rewrite"], ["shorten", "Shorten"], ["expand", "Expand"]];
const THEN: [Action, string][] = [["hook", "Sharpen hook"], ["grammar", "Fix grammar"]];
const MORE: [Action, string][] = [["improve", "Make it clearer"], ["hooks", "Five openings"], ["captions", "Three captions"], ["hashtags", "Hashtags"]];
export const TONES = ["Candid", "Warm", "Witty", "Formal", "Bold", "Educational"];

/** The first line is the opening; the rest of the text stays. */
const withOpening = (text: string, opening: string) => { const [, ...rest] = text.split("\n"); return [opening, ...rest].join("\n"); };

/** AI suggestions for a text. Nothing changes until the person picks one. */
export function Assist({ text, platform, tones = TONES, end, onUse }: { text: string; platform?: string; tones?: string[]; end?: React.ReactNode; onUse: (text: string) => void }) {
  const [found, setFound] = useState<{ action: Action; list: string[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const [shipped, setShipped] = useState(false);
  const [request, setRequest] = useState("");
  const { busy, run } = useAction();
  const blank = !text.trim();
  const ask = (action: Action, instruction?: string) => run(action, async () => {
    const { suggestions } = await api<{ suggestions: string[] }>("POST", "/ai/edit", { action, text, platform, instruction });
    setFound({ action, list: suggestions });
    setAsking(false);
  });
  const draft = () => run("custom", async () => {
    const { body } = await api<{ body: string }>("POST", "/ai/generate", { prompt: request });
    onUse(body);
    setAsking(false);
    setRequest("");
  });
  const use = (s: string) => {
    if (!found) return;
    if (found.action === "hooks") onUse(withOpening(text, s));
    else if (found.action === "hashtags") onUse(`${text.trimEnd()}${/#\S+$/.test(text.trimEnd()) ? " " : "\n\n"}${s}`);
    else onUse(s);
    if (found.action !== "hashtags" || found.list.length < 2) setFound(null);
    else setFound({ ...found, list: found.list.filter((x) => x !== s) });
  };
  const button = ([id, label]: [Action, string]) => <button key={id} type="button" className="btn ghost small" disabled={!!busy || blank} onClick={() => ask(id)}>{busy === id ? "Working…" : label}</button>;
  return (
    <>
      <div className="tools" role="group" aria-label="Writing help">
        {!blank && <span className="ai">Improve</span>}
        {blank ? <>
          <button type="button" className="btn ghost small" aria-expanded={asking} onClick={() => { setAsking(!asking); setShipped(false); }}>Draft from an idea</button>
          {!platform && <button type="button" className="btn ghost small" aria-expanded={shipped} onClick={() => { setShipped(!shipped); setAsking(false); }}>Find ideas in your work</button>}
        </> : <>
          {FIRST.map(button)}
          <Menu className="btn ghost small" disabled={!!busy} label={<>{busy === "tone" ? "Working…" : "Tone"}<Icon name="down" size={14} /></>}>{tones.map((t) => <button key={t} type="button" className="opt" onClick={() => ask("tone", t)}>{t}</button>)}</Menu>
          {THEN.map(button)}
          <Menu className="btn ghost small" disabled={!!busy} label={<>{MORE.some(([id]) => id === busy) ? "Working…" : "More"}<Icon name="down" size={14} /></>}>
            {MORE.map(([id, label]) => <button key={id} type="button" className="opt" onClick={() => ask(id)}>{label}</button>)}
            <button type="button" className="opt" onClick={() => setAsking(true)}>Ask for a change…</button>
          </Menu>
        </>}
        {end && <span className="end meta num">{end}</span>}
      </div>
      {asking && (
        <form className="tools" onSubmit={(e) => { e.preventDefault(); if (blank) draft(); else ask("custom", request); }}>
          <input style={{ flex: "1 1 200px" }} aria-label={blank ? "Your idea" : "What to change"} autoFocus maxLength={2000} value={request} placeholder={blank ? "An idea or rough notes" : "Make the ending a question"} onChange={(e) => setRequest(e.target.value)} />
          <button className="btn" disabled={!!busy || request.trim().length < 3}>{busy === "custom" ? "Writing…" : blank ? "Write it" : "Ask"}</button>
        </form>
      )}
      {shipped && <Ideas hidden={!blank} onUse={onUse} />}
      {found && (
        <div className="suggest" aria-live="polite" style={{ margin: 12 }}>
          <ul style={{ display: "grid", gap: 12 }}>
            {found.list.map((s) => <li key={s}><p className="prose">{s}</p><div><button type="button" className="btn small" onClick={() => use(s)}>{found.action === "hooks" ? "Use as the first line" : found.action === "hashtags" ? "Add" : "Use this"}</button></div></li>)}
            {!found.list.length && <li className="muted">No suggestions this time.</li>}
          </ul>
          <div><button type="button" className="link quiet" onClick={() => setFound(null)}>Keep my text</button></div>
        </div>
      )}
    </>
  );
}
