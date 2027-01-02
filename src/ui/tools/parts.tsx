"use client";
// What the free tools are made of: fields, results with a Copy button, lists of findings, and opening a page through our server.
import { useId, useState, type FormEvent, type ReactNode } from "react";
import type { Finding } from "@/core/tool-work";
import { Icon } from "../icons";
import s from "../site.module.css";
import t from "./tools.module.css";

export const Tool = ({ children }: { children: ReactNode }) => <div className={t.tool}>{children}</div>;

type FieldProps = { label: string; value: string; onChange: (v: string) => void; hint?: string; placeholder?: string; many?: boolean; className?: string; type?: "text" | "url" | "number"; error?: string; max?: number };
export function Field({ label, value, onChange, hint, placeholder, many, className, type = "text", error, max = 20_000 }: FieldProps) {
  const id = useId(), about = error || hint ? `${id}-more` : undefined;
  const shared = { id, value, placeholder, className, maxLength: max, "aria-describedby": about, "aria-invalid": error ? true : undefined, onChange: (e: { target: { value: string } }) => onChange(e.target.value) } as const;
  return (
    <div className={t.field}><label htmlFor={id}>{label}</label>
      {many ? <textarea {...shared} rows={4} /> : <input {...shared} type="text" /* not "url": browsers refuse example.com there */ inputMode={type === "number" ? "numeric" : type === "url" ? "url" : undefined} autoCapitalize={type === "url" ? "none" : undefined} spellCheck={type === "url" ? false : undefined} />}
      {error ? <span id={about} className={t.bad} role="alert">{error}</span> : hint && <small id={about}>{hint}</small>}</div>
  );
}

/** Copies, and says so in the button itself. */
export function CopyButton({ text, label = "Copy", small, disabled }: { text: string; label?: string; /** Only the icon, in a list where each line has one. */ small?: boolean; disabled?: boolean }) {
  const [said, setSaid] = useState<"" | "Copied" | "Select it and copy">("");
  const copy = () => {
    const say = (x: typeof said) => { setSaid(x); setTimeout(() => setSaid(""), 1600); };
    navigator.clipboard.writeText(text).then(() => say("Copied"), () => say("Select it and copy"));
  };
  if (small) return <button type="button" className={t.icon} aria-label={said || label} title={label} onClick={copy}><Icon name={said === "Copied" ? "check" : "copy"} size={16} /></button>;
  return <button type="button" className={`${s.b} ${s.ink}`} disabled={disabled} onClick={copy}><span aria-live="polite">{said || label}</span></button>;
}

/** The text someone takes with them. `empty` stands there until there is something to take. */
export const Out = ({ title, text, empty, label, children }: { title: string; text: string; empty?: string; label?: string; children?: ReactNode }) => (
  <><div className={t.head}><h2>{title}</h2><div className={t.row}>{children}{text && <CopyButton text={text} label={label} />}</div></div><pre className={`${t.out}${text ? "" : ` ${t.empty}`}`} tabIndex={0} aria-label={title}>{text || empty}</pre></>
);

export const Findings = ({ list }: { list: Finding[] }) => <ul className={t.found}>{list.map((f) => <li key={f.text} data-level={f.level}><Icon name={f.level === "good" ? "check" : f.level === "fix" ? "close" : "minus"} size={18} /><span>{f.level !== "good" && <b>{f.level === "fix" ? "Fix: " : "Better: "}</b>}{f.text}</span></li>)}</ul>;

/** Asks our server to open a page or file. Every error it gives is written to be read. */
export function useRead<T>(what: "tags" | "robots" | "llms" | "site") {
  const [state, set] = useState<{ busy: boolean; error: string }>({ busy: false, error: "" });
  const read = async (url: string): Promise<T | null> => {
    if (!url.trim()) { set({ busy: false, error: "Type a web address first, such as example.com." }); return null; }
    set({ busy: true, error: "" });
    try {
      const r = await fetch("/api/tools", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ do: what, url }) }), got = await r.json() as T & { error?: string };
      set({ busy: false, error: r.ok ? "" : got.error ?? "That didn’t work. Try again in a minute." });
      return r.ok ? got : null;
    } catch { set({ busy: false, error: "That didn’t work. Check your connection and try again." }); return null; }
  };
  return { ...state, read };
}

/** A web address and the button that opens it. */
export function Ask({ label, go, busy, error, onGo, hint }: { label: string; go: string; busy: boolean; error: string; onGo: (url: string) => void; hint?: string }) {
  const [url, setUrl] = useState("");
  return <form className={t.ask} onSubmit={(e: FormEvent) => { e.preventDefault(); if (!busy) onGo(url); }}><Field label={label} value={url} onChange={setUrl} placeholder="example.com" type="url" error={error} hint={hint} max={2000} /><button className={`${s.b} ${s.ink}`} aria-busy={busy}>{busy ? "Opening…" : go}</button></form>;
}

export const Pick = ({ on, onClick, children }: { on?: boolean; onClick: () => void; children: ReactNode }) => <button type="button" className={t.pick} aria-pressed={on} onClick={onClick}>{children}</button>;
export const Check = ({ on, set, children }: { on: boolean; set: (on: boolean) => void; children: ReactNode }) => <label className={t.check}><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />{children}</label>;
