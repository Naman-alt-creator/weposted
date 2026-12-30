"use client";
import { useEffect, useRef, useState } from "react";

/** A button with a small panel that opens from it. Closes on Escape, a click elsewhere, or when a choice is made. */
export function Menu({ label, children, className = "btn", name, align, up, above, title, disabled, stay }: { label: React.ReactNode; children: React.ReactNode | ((close: () => void) => React.ReactNode); className?: string; name?: string; align?: "end"; up?: boolean; /** Opens over the button instead of under it. */ above?: boolean; title?: string; disabled?: boolean; stay?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => { if (ref.current?.contains(document.activeElement)) button.current?.focus(); setOpen(false); }; // the choice disappears, so the keyboard goes back to the button
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className="pop-wrap" ref={ref} onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={button} type="button" className={className} aria-expanded={open} aria-label={name} title={title} disabled={disabled} onClick={() => setOpen(!open)}>{label}</button>
      {open && <div className={`pop${align ? ` ${align}` : ""}${up ? " up" : ""}${above ? " above" : ""}`} onClick={(e) => { if (!stay && (e.target as Element).closest(".opt, a")) close(); }}>{typeof children === "function" ? children(close) : children}</div>}
    </div>
  );
}
