"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type SaveState = "saved" | "changed" | "saving" | "failed";

/**
 * Saves changes shortly after typing stops, one request at a time and in order. A failed save keeps its
 * changes and is sent again with the next one, so nothing typed is lost while the page is open.
 */
export function useAutosave<T extends object>(send: (patch: Partial<T>) => Promise<void>) {
  const [state, setState] = useState<SaveState>("saved");
  const pending = useRef<Partial<T>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(send);
  useEffect(() => { latest.current = send; });
  const waiting = () => Object.keys(pending.current).length > 0;

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    const run = queue.current.catch(() => {}).then(async () => {
      if (!waiting()) return;
      const patch = pending.current;
      pending.current = {};
      setState("saving");
      try {
        await latest.current(patch);
        setState(waiting() ? "changed" : "saved");
      } catch (e) {
        pending.current = { ...patch, ...pending.current };
        setState("failed");
        throw e;
      }
    });
    queue.current = run;
    return run;
  }, []);

  const change = useCallback((patch: Partial<T>) => {
    pending.current = { ...pending.current, ...patch };
    setState("changed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { flush().catch(() => {}); }, 700);
  }, [flush]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (waiting()) { flush().catch(() => {}); e.preventDefault(); } };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); if (waiting()) flush().catch(() => {}); };
  }, [flush]);

  return { state, change, flush };
}
export const SAVE_TEXT: Record<SaveState, string> = { saved: "saved", changed: "saving…", saving: "saving…", failed: "not saved" };
