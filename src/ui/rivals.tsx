// Logos and cards for the comparison pages.
import Link from "next/link";
import { pathOf, type Rival } from "@/core/rivals";
import { Icon, Mark, type IconName } from "./icons";
import s from "./site.module.css";

const LINE: Record<string, IconName> = { freelancer: "person", agency: "people", "not-posting": "pause" };

/** Their logo, as they draw it. People and "nothing" get a plain icon. */
export const Logo = ({ r, size = 40 }: { r: Rival; size?: number }) => (
  <span className={s.logo} style={{ width: size, height: size }} aria-hidden>{LINE[r.id] ? <Icon name={LINE[r.id]} size={size / 2} /> : <img src={`/compare/${r.id}.webp`} width={size} height={size} alt="" />}</span>
);
export const Ours = ({ size = 40 }: { size?: number }) => <span className={`${s.logo} ${s.ours}`} style={{ width: size, height: size }} aria-hidden><Mark /></span>;

export const Rivals = ({ list }: { list: readonly Rival[] }) => (
  <ul className={s.rivals} data-plain>{list.map((r) => <li key={r.id}><Link href={pathOf(r)}><Logo r={r} /><span><b>{r.name}</b><small>{r.what}</small></span></Link></li>)}</ul>
);
