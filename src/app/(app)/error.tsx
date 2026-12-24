"use client";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div className="section"><h1>This page didn&apos;t load</h1><p className="muted">Your work is saved. Try again, and check the server&apos;s log if it keeps happening.</p><div><button className="btn primary" onClick={reset}>Try again</button></div></div>;
}
