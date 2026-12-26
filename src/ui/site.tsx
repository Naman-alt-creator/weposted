// The top, menu and footer of the public pages. The front page (public/landing.html) has the same ones in its own file.
import Link from "next/link";
import type { ReactNode } from "react";
import { breadcrumbs, EVERY, REPO, type Path } from "@/core/site";
import { PLATFORMS } from "@/platforms";
import { Mark } from "./icons";
import { withIcons } from "./named";
import s from "./site.module.css";
import { ThemeRow } from "./theme";

/** The menu, in order. tests/pages.test.ts keeps the front page's menu the same. */
export const MENU = [["/", "Home"], ["/features", "Features"], ["/platforms", "Platforms"], ["/pricing", "Pricing"], ["/open-source", "Open source"]] as const satisfies readonly (readonly [Path, string])[];

const json = (data: object) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
const To = ({ href, children }: { href: string; children: ReactNode }) => (href === "/" || !(href in EVERY) ? <a href={href}>{children}</a> : <Link href={href}>{children}</Link>);
const COLUMNS: [string, [string, string][]][] = [
  ["Product", [...MENU.map(([href, name]): [string, string] => [href, name]), ["/compare", "Compare"]]],
  ["Features", [["/features#start", "How it works"], ["/features#writing", "Writing"], ["/features#publishing", "Publishing"], ["/features#results", "Results"]]],
  ["Get started", [["/signin", "Log in"], ["/terms", "Terms"], ["/privacy", "Privacy"], ["/refunds", "Refunds"]]],
  ["Developers", [[REPO, "GitHub"], ["/api/v1/openapi.json", "API"], ["/settings/developer", "API keys and MCP"], ["https://www.gnu.org/licenses/agpl-3.0.html", "Licence"]]],
];

export function Site({ at, above, title, intro, actions, data, end, children }: { at: Path; above?: ReactNode; title: string; intro: ReactNode; actions?: ReactNode; data?: object; end: { title: string; text: string }; children: ReactNode }) {
  return (
    <div className={s.site}>
      <script type="application/ld+json" dangerouslySetInnerHTML={json(breadcrumbs(at))} />
      {data && <script type="application/ld+json" dangerouslySetInnerHTML={json(data)} />}
      <div className={s.promo}>WePosted is open source. <a className={s.u} href={REPO}>Read the code</a></div>
      <header className={s.top}>
        <a className={s.brand} href="/"><span><Mark /></span>WePosted</a>
        <nav aria-label="Main">{MENU.map(([href, name]) => (href === "/" ? <a key={href} href="/">{name}</a> : <Link key={href} href={href} aria-current={href === at ? "page" : undefined}>{name}</Link>))}</nav>
        <div className={s.row}><a className={s.b} href="/signin">Log in</a><a className={`${s.b} ${s.ink}`} href="/signin">Get started</a></div>
      </header>
      <main>
        <div className={s.intro}>{above}<h1>{title}</h1><p className={s.lede}>{withIcons(intro)}</p>{actions && <div className={s.row}>{withIcons(actions)}</div>}</div>
        {withIcons(children)}
        <section className={s.last}><h2 className={s.h2}>{end.title}</h2><p>{end.text}</p><div className={s.row}><a className={`${s.b} ${s.ink}`} href="/signin">Get started</a></div></section>
      </main>
      <footer className={s.foot}><div>
        <div className={s.cols}>{COLUMNS.map(([name, links]) => <div key={name}><span>{name}</span>{links.map(([href, label]) => <To key={label} href={href}>{withIcons(label)}</To>)}</div>)}</div>
        <div className={s.end}><span>© 2026 WePosted</span><span>Open source under AGPL-3.0</span><ThemeRow className={s.theme} /></div>
      </div></footer>
    </div>
  );
}

/** A row of channel icons: all of them, or the ones named. */
export const Icons = ({ only, size }: { only?: readonly string[]; size: number }) => <ul className={s.icons}>{PLATFORMS.filter((p) => !only || only.includes(p.id)).map((p) => <li key={p.id}><img src={`/platforms/${p.id}.svg`} width={size} height={size} alt={p.name} title={p.name} /></li>)}</ul>;

/** A heading, and what it covers in a grid. */
export const Part = ({ id, title, items, children }: { id: string; title: string; items: readonly (readonly [string, ReactNode])[]; children?: ReactNode }) => (
  <section className={s.part} id={id}>
    <h2 className={s.h2}>{withIcons(title)}</h2>
    <dl className={items.length % 3 ? s.grid : `${s.grid} ${s.three}`}>{items.map(([name, text]) => <div key={name}><dt>{withIcons(name)}</dt><dd>{withIcons(text)}</dd></div>)}</dl>
    {children}
  </section>
);

/** A picture of the real app, in the colours of the page around it. */
export const Shot = ({ step, alt, caption }: { step: number; alt: string; caption: string }) => (
  <figure className={s.shot}>
    <img className={s.day} src={`/demo/step-${step}.webp`} width={1360} height={850} loading="lazy" alt={alt} />
    <img className={s.night} src={`/demo/step-${step}-dark.webp`} width={1360} height={850} loading="lazy" alt={alt} />
    <figcaption>{caption}</figcaption>
  </figure>
);
