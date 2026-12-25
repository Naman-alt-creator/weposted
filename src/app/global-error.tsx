"use client";
import { useEffect } from "react";
import "./globals.css";

/** Shown only when the page around everything else fails. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  useEffect(() => { window.wepostedTheme?.show(); }, []); // this page replaces <html>, and the theme with it
  return <html lang="en"><body><div className="door"><main className="arrive"><div><h1>WePosted didn&apos;t load</h1><p>Your work is saved. Try again, and check the server&apos;s log if it keeps happening.</p><p style={{ marginTop: 24 }}><button className="btn primary" onClick={reset}>Try again</button></p></div></main></div></body></html>;
}
