"use client";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ApiError } from "./api";
import { Dialog, useAction } from "./feedback";
import { Icon } from "./icons";

type Before = () => Promise<void>;
const WindowContext = createContext<{ close: () => void; onClose: (before: Before) => () => void }>({ close: () => {}, onClose: () => () => {} });

/** Something to finish before the window closes, such as saving. If it throws, the person decides. */
export function useBeforeClose(before: Before) {
  const { onClose } = useContext(WindowContext);
  const latest = useRef(before);
  useEffect(() => { latest.current = before; });
  useEffect(() => onClose(() => latest.current()), [onClose]);
}
export const useWindow = () => useContext(WindowContext);

export function WindowHead({ title, meta, children }: { title: React.ReactNode; meta?: React.ReactNode; children?: React.ReactNode }) {
  const { close } = useWindow();
  return <header className="window-head"><div className="t"><h1 className="clip">{title}</h1>{meta && <span className="meta">{meta}</span>}</div><div className="actions">{children}<button type="button" className="btn icon ghost" aria-label="Close" title="Close" onClick={close}><Icon name="close" /></button></div></header>;
}

/** A window over the page. `direct`: it was opened by its address, so closing goes to Home instead of back. */
export function Window({ direct, children }: { direct?: boolean; children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [stuck, setStuck] = useState<string | null>(null);
  const router = useRouter();
  const { run } = useAction();
  const panel = useRef<HTMLDivElement>(null);
  const guards = useRef(new Set<Before>());
  const onClose = useCallback((before: Before) => { guards.current.add(before); return () => { guards.current.delete(before); }; }, []);

  const leave = useCallback(() => {
    // The page underneath was drawn before this post changed.
    if (direct) { router.push("/home"); router.refresh(); return; }
    window.addEventListener("popstate", () => setTimeout(() => router.refresh(), 0), { once: true });
    router.back();
  }, [direct, router]);
  const close = useCallback(() => { run("close", async () => {
    try { for (const g of guards.current) await g(); } catch (e) { setStuck(e instanceof ApiError ? e.message : "Your last changes couldn't be saved."); return; }
    leave();
  }); }, [run, leave]);

  useEffect(() => setReady(true), []); // there is no document.body to open in on the server
  useEffect(() => {
    const app = document.querySelector<HTMLElement>(".app");
    const from = document.activeElement as HTMLElement | null;
    if (app) app.inert = true;
    const root = document.documentElement;
    if (window.innerWidth > root.clientWidth) root.style.scrollbarGutter = "stable"; // hiding the scrollbar must not move the page
    root.style.overflow = "hidden";
    return () => { if (app) app.inert = false; root.style.overflow = root.style.scrollbarGutter = ""; from?.focus?.({ preventScroll: true }); };
  }, []);
  useEffect(() => { if (ready && !panel.current?.contains(document.activeElement)) panel.current?.focus(); }, [ready]);
  useEffect(() => {
    // Escape belongs to the innermost open thing.
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("dialog[open], .window .pop")) close(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [close]);

  const context = useMemo(() => ({ close, onClose }), [close, onClose]);
  if (!ready) return null;
  return createPortal(
    <WindowContext value={context}>
      <div className="window" onPointerDown={(e) => { if (e.target === e.currentTarget && e.clientX < e.currentTarget.clientWidth /* not its scrollbar */ && !document.querySelector(".window .pop")) close(); }}>
        <div className="window-in" ref={panel} role="dialog" aria-modal="true" aria-label="Post" tabIndex={-1}>{children}</div>
      </div>
      {stuck && <Dialog title="Close without saving?" onClose={() => setStuck(null)}>
        <p className="muted">{stuck}</p>
        <div className="foot"><button type="button" className="btn" onClick={leave}>Close anyway</button><button type="button" className="btn primary" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Keep editing</button></div>
      </Dialog>}
    </WindowContext>, document.body);
}
