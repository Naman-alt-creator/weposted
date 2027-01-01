"use client";
import { useEffect } from "react";

// A note in this browser that someone is signed in. It holds no name and opens nothing: the public pages only use it to say "Open WePosted". public/menu.js reads it.
const NOTE = "weposted_in", DAY = 86400_000;
const note = (run: () => void) => { try { run(); } catch { /* storage is switched off */ } };

/** Once a day, give the sign-in another 90 days, so people who use the app are never asked again. A page can't renew it by itself. */
export function Remember() {
  useEffect(() => note(() => {
    if (Date.now() - Number(localStorage.getItem(NOTE) ?? 0) < DAY) return;
    fetch("/api/auth/session").then((r) => { if (r.ok) note(() => localStorage.setItem(NOTE, String(Date.now()))); }, () => {});
  }), []);
  return null;
}
/** On the sign-in page, which only people who are signed out see. */
export function Forget() {
  useEffect(() => note(() => localStorage.removeItem(NOTE)), []);
  return null;
}
