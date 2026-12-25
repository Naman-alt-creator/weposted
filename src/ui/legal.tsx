import Link from "next/link";
import type { ReactNode } from "react";
import { Mark } from "./icons";

const PAGES = [["terms", "Terms"], ["privacy", "Privacy"], ["refunds", "Refunds"]] as const;

/** Where people can reach whoever runs the hosted version. */
export function Contact() {
  const mail = process.env.WEPOSTED_SUPPORT_EMAIL;
  return mail ? <a className="link" href={`mailto:${mail}`}>{mail}</a> : <a className="link" href="https://github.com/Naman-alt-creator/weposted/issues">our GitHub issues page</a>;
}

export function Legal({ at, title, intro, children }: { at: (typeof PAGES)[number][0]; title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <div className="door">
      <header><Link href="/" className="brand"><Mark />WePosted</Link><nav className="actions" aria-label="Legal">{PAGES.map(([id, name]) => <Link key={id} href={`/${id}`} className="btn ghost small" aria-current={id === at ? "page" : undefined}>{name}</Link>)}</nav></header>
      <main className="legal">
        <div><h1>{title}</h1><p>{intro}</p></div>
        {children}
        <p className="meta">Last changed on 25 December 2026.</p>
      </main>
    </div>
  );
}
