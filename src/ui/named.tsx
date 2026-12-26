// On the public pages an app's name comes with its icon, the first time a heading, a sentence or a card says it.
import { cloneElement, Fragment, isValidElement, type ReactNode } from "react";
import { PLATFORMS } from "@/platforms";

const IDS: Record<string, string> = { ...Object.fromEntries(PLATFORMS.map((p) => [p.name, p.id])), Facebook: "facebook", YouTube: "youtube", GitHub: "github" };
const NAMES = new RegExp(`(?<![\\w-])(${Object.keys(IDS).sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\w-])`);

/** The text cut into plain parts and names: ["The ", { id, name }, " agent"]. */
export function namesIn(text: string): (string | { id: string; name: string })[] {
  const seen = new Set<string>();
  return text.split(NAMES).map((part, i) => { if (i % 2 === 0 || seen.has(part)) return part; seen.add(part); return { id: IDS[part], name: part }; }).filter((x) => x !== "");
}

const SKIP = new Set(["pre", "code", "small", "img", "svg", "script", "figure"]);
/** Everything inside, with the icons added. Leaves other components alone: they bring their own. */
export function withIcons(node: ReactNode): ReactNode {
  if (typeof node === "string") {
    const parts = namesIn(node);
    return parts.every((p) => typeof p === "string") ? node : <span>{parts.map((p, i) => (typeof p === "string" ? <Fragment key={i}>{p}</Fragment> : <span key={i} className="appname"><img src={`/platforms/${p.id}.svg`} width={16} height={16} alt="" />{p.name}</span>))}</span>; // one piece, so a flex or grid parent keeps the spaces
  }
  if (Array.isArray(node)) return node.map((n, i) => { const done = withIcons(n); return typeof done === "string" ? <Fragment key={`t${i}`}>{done}</Fragment> : isValidElement(done) && done.key === null ? cloneElement(done, { key: `e${i}` }) : done; });
  if (!isValidElement<{ children?: ReactNode; "data-plain"?: boolean }>(node) || (typeof node.type !== "string" && node.type !== Fragment) || SKIP.has(node.type as string) || node.props["data-plain"]) return node;
  return node.props.children === undefined ? node : cloneElement(node, undefined, withIcons(node.props.children));
}
