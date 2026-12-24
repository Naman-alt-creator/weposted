"use client";
import { useEffect, useState } from "react";
import { api } from "../api";
import { useAction } from "../feedback";
import type { PlatformInfo } from "../types";

const words = (key: string) => { const s = key.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(); return s[0].toUpperCase() + s.slice(1); };

/** A post's platform settings (board, visibility, category…), drawn from the adapter's own description of them. */
export function SettingsForm({ platform, values, accountId, disabled, onChange }: { platform: PlatformInfo; values: Record<string, unknown>; accountId: string | null; disabled: boolean; onChange: (values: Record<string, unknown>) => void }) {
  const [choices, setChoices] = useState<Record<string, { id: string; name: string }[]>>({});
  const { run } = useAction();
  const live = platform.settingsWithChoices.join();
  useEffect(() => {
    if (!accountId || !live) return;
    let on = true;
    run("choices", async () => { for (const key of live.split(",")) { const list = await api<{ id: string; name: string }[]>("GET", `/accounts/${accountId}/choices/${key}`); if (on) setChoices((c) => ({ ...c, [key]: list })); } });
    return () => { on = false; };
  }, [accountId, live, run]);
  const fields = Object.entries(platform.settings?.properties ?? {});
  if (!fields.length) return null;
  const set = (key: string, value: unknown) => { const next = { ...values }; if (value === "" || value === undefined) delete next[key]; else next[key] = value; onChange(next); };
  return (
    <div className="pair">
      {fields.map(([key, f]) => {
        const id = `s-${key}`;
        const value = values[key] ?? f.default;
        const options = f.enum?.map((e) => ({ id: e, name: words(e) })) ?? (choices[key]?.length ? choices[key] : null);
        const label = `${f.title ?? words(key)}${platform.settings?.required?.includes(key) ? "" : " (optional)"}`;
        if (f.type === "boolean") return <label key={key} className="check"><input type="checkbox" disabled={disabled} checked={Boolean(value)} onChange={(e) => set(key, e.target.checked)} />{f.title ?? words(key)}</label>;
        return (
          <div className="field" key={key}><label htmlFor={id}>{label}</label>
            {options ? <select id={id} disabled={disabled} value={String(value ?? "")} onChange={(e) => set(key, e.target.value)}><option value="">Choose…</option>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
              : <input id={id} disabled={disabled} type={f.type === "integer" || f.type === "number" ? "number" : "text"} value={String(value ?? "")} onChange={(e) => set(key, f.type === "integer" || f.type === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)} />}
            {f.description && <span className="help">{f.description}</span>}
          </div>
        );
      })}
    </div>
  );
}
