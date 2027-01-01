import Link from "next/link";
import type { ReactNode } from "react";
import { byHand } from "@/core/access";
import { breadcrumbs, PAGES as SEEN } from "@/core/site";
import { Frame } from "./site";
import s from "./site.module.css";

const PAGES = [["terms", "Terms"], ["privacy", "Privacy"], ["refunds", "Refunds"]] as const;

/** Where people can reach whoever runs the hosted version. */
export function Contact() {
  const mail = process.env.WEPOSTED_SUPPORT_EMAIL;
  return mail ? <a className="link" href={`mailto:${mail}`}>{mail}</a> : <a className="link" href="https://github.com/Naman-alt-creator/weposted/issues">our GitHub issues page</a>;
}

/** How to get an account on the WePosted we host. Says nothing once anyone can sign in. */
export const AskForOne = () => (byHand() ? <>We add new accounts one by one for now. Write to <Contact /> to get yours. </> : null);

export function Legal({ at, title, intro, children }: { at: (typeof PAGES)[number][0]; title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <Frame at={`/${at}`} data={[breadcrumbs(`/${at}`)]}>
      <div className={s.intro}><h1>{title}</h1><p className={s.lede}>{intro}</p>
        <nav className={s.row} aria-label="Legal">{PAGES.map(([id, name]) => <Link key={id} href={`/${id}`} className={id === at ? `${s.b} ${s.ink}` : s.b} aria-current={id === at ? "page" : undefined}>{name}</Link>)}</nav></div>
      <div className={`${s.part} ${s.near} ${s.legal}`}>
        {children}
        <p className={s.fine}>Last changed on {new Date(SEEN[`/${at}`].changed).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}.</p>
      </div>
    </Frame>
  );
}
