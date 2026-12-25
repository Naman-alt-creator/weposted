"use client";
import { useEffect, useState } from "react";
import { api } from "../api";
import type { PlatformInfo } from "../types";

const words = (key: string) => { const s = key.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(); return s[0].toUpperCase() + s.slice(1); };

/** A post's platform settings (board, visibility, category…), drawn from the adapter's own description of them. */
export function SettingsForm({ platform, values, accountId, disabled, onChange }: { platform: PlatformInfo; values: Record<string, unknown>; accountId: string | null; disabled: boolean; onChange: (values: Record<string, unknown>) => void }) {
  const [choices, setChoices] = useState<Record<string, { id: string; name: string }[]>>({});
  const [failed, setFailed] = useState("");
  const [attempt, setAttempt] = useState(0);
  const live = platform.settingsWithChoices.join();
  useEffect(() => {
    if (!accountId || !live) return;
    let on = true;
    void (async () => {
      setFailed("");
      setChoices({}); // another account has its own boards and categories
      try {
        for (const key of live.split(",")) {
          const list = await api<{ id: string; name: string }[]>("GET", `/accounts/${accountId}/choices/${key}`);
          if (!on) return;
          setChoices((c) => ({ ...c, [key]: list }));
        }
      } catch (e) { if (on) setFailed(e instanceof Error ? e.message : "The list couldn't be loaded."); }
    })();
    return () => { on = false; };
  }, [accountId, live, attempt]);
  const fields = Object.entries(platform.settings?.properties ?? {});
  if (!fields.length) return null;
  const set = (key: string, value: unknown) => { const next = { ...values }; if (value === "" || value === undefined) delete next[key]; else next[key] = value; onChange(next); };
  return (
    <div className="pair">
      {fields.map(([key, f]) => {
        const id = `s-${key}`;
        const value = values[key] ?? f.default;
        const options = f.enum?.map((e) => ({ id: e, name: words(e) })) ?? choices[key] ?? null;
        const listed = platform.settingsWithChoices.includes(key); // only the account knows the answers, so nobody should type one
        const label = `${f.title ?? words(key)}${platform.settings?.required?.includes(key) || f.default !== undefined ? "" : " (optional)"}`;
        if (f.type === "boolean") return <label key={key} className="check"><input type="checkbox" disabled={disabled} checked={Boolean(value)} onChange={(e) => set(key, e.target.checked)} />{f.title ?? words(key)}</label>;
        return (
          <div className="field" key={key}><label htmlFor={id}>{label}</label>
            {options || listed ? <select id={id} disabled={disabled || !options?.length} value={String(value ?? "")} onChange={(e) => set(key, e.target.value)}>{f.default === undefined && <option value="">{options?.length || !accountId ? "Choose…" : options ? "Nothing to choose from yet" : failed ? "Couldn't load the list" : `Asking ${platform.name}…`}</option>}{options?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
              : <input id={id} disabled={disabled} type={f.type === "integer" || f.type === "number" ? "number" : "text"} value={String(value ?? "")} onChange={(e) => set(key, f.type === "integer" || f.type === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)} />}
            {listed && !options && failed && <span className="err" role="alert">{failed} <button type="button" className="link" onClick={() => setAttempt((n) => n + 1)}>Try again</button></span>}
            {f.description && <span className="help">{f.description}</span>}
          </div>
        );
      })}
    </div>
  );
}
