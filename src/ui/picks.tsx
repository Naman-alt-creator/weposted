"use client";
import { useState } from "react";
import { MAX_AIMS, type Pick } from "@/core/aims";

/** Choose as many as fit, or say it in your own words. What they wrote themselves is kept as one more answer. */
export function Picks({ id, label, options, value, own, onChange, small }: { id: string; label: string; options: Pick[]; value: string[]; /** An example of an answer that isn't on the list. */ own: string; onChange: (next: string[]) => void; small?: boolean }) {
  const known = (v: string) => options.some((o) => o.name === v);
  const picked = value.filter(known);
  const written = value.filter((v) => !known(v)).join("; ");
  const [open, setOpen] = useState(Boolean(written)); // their own words get a box once they ask for one
  const full = value.length >= MAX_AIMS;
  const toggle = (name: string) => onChange(value.includes(name) ? value.filter((v) => v !== name) : [...picked, name, ...value.filter((v) => !known(v))]);
  return (
    <div className="section" style={{ gap: small ? 8 : 16 }}>
      <div className={small ? "chips" : "picks"} role="group" aria-label={label}>
        {options.map((o) => <button key={o.name} type="button" className={small ? "chip" : "card pick"} aria-pressed={value.includes(o.name)} disabled={full && !value.includes(o.name)} onClick={() => toggle(o.name)}>{small ? o.name : <><b>{o.name}</b><span className="meta">{o.hint}</span></>}</button>)}
        {small && !open && <button type="button" className="chip" disabled={full} onClick={() => setOpen(true)}>Something else</button>}
      </div>
      {(!small || open) && <input id={id} autoFocus={small && !written} aria-label={`${label} Something else`} maxLength={120} value={written} placeholder={`Something else, such as ${own}`} onChange={(e) => onChange(e.target.value.trim() ? [...picked.slice(0, MAX_AIMS - 1), e.target.value.slice(0, 120)] : picked)} />}
    </div>
  );
}
