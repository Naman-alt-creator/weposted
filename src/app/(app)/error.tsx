"use client";
import { Head } from "@/ui/head";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <><Head title="This page didn't load" /><div className="page"><div className="empty"><p>Your work is saved. Try again, and check the server&apos;s log if it keeps happening.</p><button className="btn primary" onClick={reset}>Try again</button></div></div></>;
}
