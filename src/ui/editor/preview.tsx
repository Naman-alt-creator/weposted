"use client";
import { Fragment, useState, type ReactNode } from "react";
import type { Version } from "../types";
import type { File_ } from "./media";

export type Shown = { platform: string; platformName: string; body: "single" | "thread" | "outline"; content: Version["content"]; files: File_[]; account: Version["account"]; article: boolean; folds: boolean; mediaFirst: boolean; comment?: string };

/** Links, mentions and hashtags stand out the way they do on the platforms. Only our own elements are made, never HTML from the text. */
const rich = (text: string): ReactNode[] => text.split(/(https?:\/\/\S+|[@#][\p{L}\p{N}_.]*[\p{L}\p{N}_])/gu).map((t, i) => (i % 2 ? <span key={i} style={{ textDecoration: "underline", textDecorationColor: "var(--border)", textUnderlineOffset: 3 }}>{t}</span> : t));

export function Shots({ files }: { files: File_[] }) {
  if (!files.length) return null;
  return <div className={`shots${files.length > 1 ? " many" : ""}`}>{files.map((m) => (m.kind === "image" ? <img key={m.id} src={m.url} alt={m.alt} loading="lazy" /> : m.kind === "video" ? <video key={m.id} src={m.url} controls preload="metadata" /> : <p key={m.id} className="file">PDF carousel</p>))}</div>;
}

export function Face({ account, name }: { account: Shown["account"]; name: string }) {
  const [broken, setBroken] = useState(false);
  return account?.avatar && !broken ? <img className="face" src={account.avatar} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : <span className="face" aria-hidden>{name.slice(0, 1).toUpperCase()}</span>;
}

function Words({ text, folds }: { text: string; folds: boolean }) {
  const [all, setAll] = useState(false);
  const long = folds && (text.length > 220 || text.split("\n").length > 4);
  if (!text) return null;
  return <><div className={`words${long && !all ? " fold" : ""}`}>{rich(text)}</div>{long && <button type="button" className="link more" onClick={() => setAll(!all)}>{all ? "Show less" : "Show the rest"}</button>}</>;
}

const inline = (text: string): ReactNode[] => text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g).map((t, i) => {
  if (i % 2 === 0) return t;
  const link = t.match(/^\[([^\]]+)\]\((.+)\)$/);
  return link ? <a key={i} className="link" href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a> : t.startsWith("**") ? <strong key={i}>{t.slice(2, -2)}</strong> : <em key={i}>{t.slice(1, -1)}</em>;
});
export const anchor = (heading: string) => heading.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
const cells = (l: string) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
/** Enough Markdown to judge an article: headings, lists, tables, quotes, bold, italic and links. */
export function Markdown({ text, levels }: { text: string; /** Keep "#" and "##" apart, for a page of its own. */ levels?: boolean }) {
  return <>{text.split(/\n{2,}/).map((block, i) => {
    const lines = block.trim().split("\n");
    if (/^#{1,6}\s/.test(block)) { const H = !levels ? "h4" : lines[0].startsWith("###") ? "h4" : lines[0].startsWith("##") ? "h3" : "h2"; return <Fragment key={i}><H id={H === "h3" ? anchor(lines[0].replace(/^#+\s*/, "")) : undefined}>{inline(lines[0].replace(/^#+\s*/, ""))}</H>{lines.length > 1 && <p>{inline(lines.slice(1).join("\n"))}</p>}</Fragment>; }
    if (lines.length > 1 && /^\|(\s*:?-+:?\s*\|)+$/.test(lines[1])) return <div key={i} className="table" tabIndex={0} role="region" aria-label={cells(lines[0]).join(", ")}><table><thead><tr>{cells(lines[0]).map((c, n) => <th key={n}>{inline(c)}</th>)}</tr></thead><tbody>{lines.slice(2).map((l, n) => <tr key={n}>{cells(l).map((c, k) => <td key={k}>{inline(c)}</td>)}</tr>)}</tbody></table></div>;
    if (lines.every((l) => /^[-*]\s/.test(l))) return <ul key={i}>{lines.map((l, n) => <li key={n}>{inline(l.slice(2))}</li>)}</ul>;
    if (lines.every((l) => /^\d+[.)]\s/.test(l))) return <ol key={i}>{lines.map((l, n) => <li key={n}>{inline(l.replace(/^\d+[.)]\s/, ""))}</li>)}</ol>;
    if (lines.every((l) => l.startsWith(">"))) return <blockquote key={i}>{inline(lines.map((l) => l.replace(/^>\s?/, "")).join("\n"))}</blockquote>;
    return <p key={i} style={{ whiteSpace: "pre-wrap" }}>{inline(block.trim())}</p>;
  })}</>;
}

/** Roughly how a version will look. The layout follows its format, so new platforms get a sensible preview without extra work. */
export function Preview({ v, under }: { v: Shown; under?: ReactNode }) {
  const foot = <div className="under">{under}</div>;
  const name = v.account?.name || "Your name";
  const by = <div><b>{name}</b><span className="meta">{v.account?.handle ?? "your account"}</span></div>;
  const { content, files } = v;
  if (v.body === "thread" || v.comment) {
    const parts = [...(v.body === "thread" ? (content.parts.length ? content.parts : [""]) : [content.text]), ...(v.comment ? [v.comment] : [])];
    return <div className="pv">{parts.map((p, i) => <div className="post" key={i}><Face account={v.account} name={name} /><div><b style={{ fontWeight: 600 }}>{name}</b>{v.comment && i === parts.length - 1 ? <span className="meta"> · first comment</span> : null}<div className="words">{rich(p)}</div>{i === 0 && <Shots files={files} />}</div></div>)}{foot}</div>;
  }
  if (v.article) return <div className="pv"><Shots files={files.slice(0, 1)} /><article>{content.title && <h3>{content.title}</h3>}<Markdown text={content.text} /></article>{foot}</div>;
  // Where the picture is the post, it comes first and the text is its caption.
  if (v.body === "outline" || v.mediaFirst) return <div className="pv"><div className="by"><Face account={v.account} name={name} />{by}</div>{files.length ? <Shots files={files} /> : <p className="file" style={{ background: "var(--nav-active)", marginTop: 14 }}>Add files to see them here</p>}{content.title && <p className="words" style={{ fontWeight: 500 }}>{content.title}</p>}<Words text={content.text} folds={v.folds} />{foot}</div>;
  return <div className="pv"><div className="by"><Face account={v.account} name={name} />{by}</div><Words text={content.text} folds={v.folds} /><Shots files={files} />{foot}</div>;
}
