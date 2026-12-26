"use client";
import { useState, useSyncExternalStore } from "react";

const THEMES = [["light", "Light"], ["dark", "Dark"], ["device", "Device"]] as const;
type Theme = (typeof THEMES)[number][0];
/** Made by public/theme.js, which runs before the page is drawn. */
declare global { interface Window { wepostedTheme?: { get: () => Theme; set: (to: Theme) => void; show: () => void } } }

/** Light, dark, or whatever the device uses. Only shown inside a menu that someone opened, so the browser is always there. */
export function ThemePick() {
  const [now, setNow] = useState<Theme>(() => window.wepostedTheme?.get() ?? "light");
  return (
    <div className="theme"><span>Theme</span>
      <div className="seg" role="group" aria-label="Theme">
        {THEMES.map(([id, name]) => <button key={id} type="button" aria-pressed={now === id} onClick={() => { window.wepostedTheme?.set(id); setNow(id); }}>{name}</button>)}
      </div>
    </div>
  );
}

const still = () => () => {};
/** The same choice at the bottom of a public page. The server can't know it, so nothing is marked until the page runs. */
export function ThemeRow({ className }: { className?: string }) {
  const saved = useSyncExternalStore(still, () => window.wepostedTheme?.get() ?? "light", () => null);
  const [picked, setPicked] = useState<Theme | null>(null);
  return (
    <div className={className} role="group" aria-label="Theme">
      {THEMES.map(([id, name]) => <button key={id} type="button" aria-pressed={(picked ?? saved) === id} onClick={() => { window.wepostedTheme?.set(id); setPicked(id); }}>{name}</button>)}
    </div>
  );
}
