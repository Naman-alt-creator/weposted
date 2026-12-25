import Link from "next/link";
import type { ReactNode } from "react";
import { breadcrumbs, PAGES as SEEN } from "@/core/site";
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
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbs(`/${at}`)).replace(/</g, "\\u003c") }} />
      <header><a href="/" className="brand"><Mark />WePosted</a><nav className="actions" aria-label="Legal">{PAGES.map(([id, name]) => <Link key={id} href={`/${id}`} className="btn ghost small" aria-current={id === at ? "page" : undefined}>{name}</Link>)}</nav></header>
      <main className="legal">
        <div><h1>{title}</h1><p>{intro}</p></div>
        {children}
        <p className="meta">Last changed on {new Date(SEEN[`/${at}`].changed).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}.</p>
      </main>
    </div>
  );
}
