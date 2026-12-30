"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { messageOf } from "./api";
import { Icon } from "./icons";

type Toast = { id: number; text: string; error: boolean };
const ToastContext = createContext<(text: string, error?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function Toaster({ children }: { children: React.ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const next = useRef(1);
  const drop = (id: number) => setList((l) => l.filter((t) => t.id !== id));
  const show = useCallback((text: string, error = false) => {
    const id = next.current++;
    setList((l) => [...l.slice(-2), { id, text, error }]);
    // Errors stay until dismissed, so there is time to read them.
    if (!error) setTimeout(() => drop(id), 5000);
  }, []);
  return (
    <ToastContext value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {list.map((t) => <div key={t.id} className="toast"><span>{t.text}</span><button aria-label="Dismiss" onClick={() => drop(t.id)}><Icon name="close" size={14} /></button></div>)}
      </div>
    </ToastContext>
  );
}

/** Run one action at a time, show what's running, and report failures. Resolves to undefined when it failed. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const running = useRef(false);
  const toast = useToast();
  const run = useCallback(async <T,>(key: string, work: () => Promise<T>): Promise<T | undefined> => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(key);
    try { return await work(); } catch (e) { toast(messageOf(e), true); return undefined; } finally { running.current = false; setBusy(null); }
  }, [toast]);
  return { busy, run };
}

export function Dialog({ title, mark, closable, onClose, large, children }: { title: string; mark?: React.ReactNode; /** Shows a close button, for one with a lot in it. */ closable?: boolean; onClose: () => void; large?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} className={large ? "large" : closable ? "roomy" : undefined} aria-label={title} onClose={() => { setTimeout(onClose, 150); /* let it fade out first */ }} onClick={(e) => { if (e.target === ref.current || (!e.metaKey && !e.ctrlKey && !e.shiftKey && (e.target as Element).closest("a[href^='/']:not([target])"))) ref.current?.close(); /* the edge, or a link to somewhere else in the app */ }}>
      <div>{closable ? <div className="between"><h2 className="actions">{mark}{title}</h2><button type="button" className="btn icon ghost" aria-label="Close" onClick={() => ref.current?.close()}><Icon name="close" /></button></div> : <h2>{title}</h2>}{children}</div>
    </dialog>
  );
}

/** Says what will happen and asks first. */
export function Confirm({ title, body, confirm, action, onClose }: { title: string; body: React.ReactNode; confirm: string; action: () => Promise<unknown>; onClose: () => void }) {
  const { busy, run } = useAction();
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="muted">{body}</div>
      <div className="foot">
        <button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button>
        <button type="button" className="btn primary" disabled={!!busy} onClick={async () => { await run("go", action); onClose(); }}>{busy ? "Working…" : confirm}</button>
      </div>
    </Dialog>
  );
}

/** A button that asks before it acts. */
export function ConfirmButton({ className = "btn small", disabled, children, ...ask }: Omit<Parameters<typeof Confirm>[0], "onClose"> & { className?: string; disabled?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" className={className} disabled={disabled} onClick={() => setOpen(true)}>{children}</button>{open && <Confirm {...ask} onClose={() => setOpen(false)} />}</>;
}

export function CopyButton({ text, children = "Copy", className = "btn small" }: { text: string; children?: React.ReactNode; className?: string }) {
  const toast = useToast();
  return <button type="button" className={className} onClick={() => navigator.clipboard.writeText(text).then(() => toast("Copied."), () => toast("Your browser didn't allow copying. Select the text instead.", true))}>{children}</button>;
}
