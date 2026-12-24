"use client";
import { useState } from "react";
import { Icon } from "./icons";

/** A list of short words or names. Enter or a comma adds one. */
export function Words({ id, label, help, value, placeholder, max = 60, onChange }: { id: string; label: string; help?: string; value: string[]; placeholder?: string; max?: number; onChange: (next: string[]) => void }) {
  const [text, setText] = useState("");
  const add = () => {
    const found = text.split(",").map((w) => w.trim().slice(0, max)).filter((w) => w && !value.includes(w));
    if (found.length) onChange([...value, ...new Set(found)]);
    setText("");
  };
  return (
    <div className="field"><label htmlFor={id}>{label}</label>
      {value.length > 0 && <div className="chips">{value.map((w) => <span className="tag" key={w}>{w}<button type="button" aria-label={`Remove ${w}`} onClick={() => onChange(value.filter((x) => x !== w))}><Icon name="close" size={12} /></button></span>)}</div>}
      <input id={id} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } else if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1)); }} />
      {help && <span className="help">{help}</span>}</div>
  );
}
