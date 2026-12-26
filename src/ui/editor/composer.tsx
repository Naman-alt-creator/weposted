"use client";
import { Fragment, type ReactNode } from "react";
import { colours, lookFor, type Look, type Tool } from "./looks";
import { Face, Markdown, Shots, type Shown } from "./preview";

/** Simple line drawings in the spirit of each network's buttons. */
const DRAW: Record<Tool, string> = {
  image: "M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.500-2.500L20 18M15.500 9.500h.01", gif: "M3.500 6h17v12h-17zM10 10.200H8a1 1 0 0 0-1 1v1.600a1 1 0 0 0 1 1h2V12M12.700 10v4M15.500 14v-4H18M15.500 12h2", smile: "M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM8.500 14a4 4 0 0 0 7 0M9 9.500h.01M15 9.500h.01",
  poll: "M4 5h4v4H4zM4 15h4v4H4zM11.500 7H20M11.500 17H20", later: "M19.500 11V6h-15v13.500H11M4.500 10h15M8.500 3.500V6M15.500 3.500V6M17 14a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM17 16v1.500l1 1", tag: "M12.500 4H20v7.500L11.500 20 4 12.500zM16 8h.01",
  pin: "M12 21s7-6.200 7-11.200a7 7 0 0 0-14 0C5 14.800 12 21 12 21zM12 7.500a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600z", megaphone: "M4 10v4h4l10 5V5L8 10zM8 14v5h3v-3.500", lock: "M6 11h12v9H6zM9 11V7.500a3.200 3.200 0 0 1 6.200-1M12 14.500v2",
  badge: "M12 3l2.300 1.900 3-.2.700 2.900 2.500 1.600L19.400 12l1.100 2.800-2.500 1.600-.700 2.900-3-.2L12 21l-2.300-1.900-3 .2-.700-2.900-2.500-1.600L4.600 12 3.500 9.200 6 7.600l.700-2.900 3 .2zM9 10.500h6M10 13.500h4", plus: "M12 5v14M5 12h14", video: "M3.500 6.500h11v11h-11zM14.500 10.500l6-3v9l-6-3", clip: "M19 11l-7.500 7.500a4.200 4.200 0 0 1-6-6L13 5a2.800 2.800 0 0 1 4 4l-7.500 7.500a1.400 1.400 0 0 1-2-2L14 8",
  link: "M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1", audio: "M9 18V6l10-2v12M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z", camera: "M3.500 7.500H8L9.500 5h5L16 7.500h4.500V19h-17zM12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z", hash: "M9.500 4l-2 16M16.500 4l-2 16M4.500 9h16M3.500 15h16",
  warn: "M12 4l9 16H3zM12 10v4.500M12 17.200h.01", list: "M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01", bold: "M7 5h6a3.500 3.500 0 0 1 0 7H7zM7 12h7a3.500 3.500 0 0 1 0 7H7z", italic: "M10 5h7M7 19h7M14 5l-4 14", quote: "M5 6v12M10 8h9M10 12h9M10 16h6", code: "M8.500 7L3.500 12l5 5M15.500 7l5 5-5 5", heading: "M6 5v14M18 5v14M6 12h12", text: "M3 18l4.500-12L12 18M4.500 14h6M20 18v-7M20 14.500a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  gift: "M4 9h16v4H4zM5.500 13v7h13v-7M12 9v11M12 9S10.500 4 8 4.500 7.500 9 12 9zM12 9s1.500-5 4-4.500S16.500 9 12 9z", sticker: "M19.500 13V6.500a2 2 0 0 0-2-2h-11a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H13zM19.500 13H15a2 2 0 0 0-2 2v4.500", bits: "M12 3l6 9-6 9-6-9zM6 12l6 2.500 6-2.500", at: "M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM15.500 8.500V13a2.500 2.500 0 0 0 5 0v-1a8.500 8.500 0 1 0-3.500 6.900",
  down: "M7 10l5 5 5-5", close: "M6 6l12 12M18 6L6 18", back: "M20 12H4.500M11 5l-7 7 7 7", globe: "M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM3.500 12h17M12 3.500c5 5.500 5 11.500 0 17-5-5.500-5-11.500 0-17z", eye: "M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 9.300a2.700 2.700 0 1 0 0 5.400 2.700 2.700 0 0 0 0-5.400z", comment: "M4 5h16v11h-8l-5 4v-4H4z",
  rings: "M9 6a6 6 0 1 0 0 12A6 6 0 0 0 9 6zM15 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z", people: "M9 5a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM2.500 20a6.500 6.500 0 0 1 13 0M16 5.500a3.200 3.200 0 0 1 0 6M18 14.500a6 6 0 0 1 3.500 5.500", send: "M4 4.500l17 7.500-17 7.500 3-7.500zM7 12h7", clock: "M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 7.500V12l3 2.500", person: "M12 4.500a3.800 3.800 0 1 0 0 7.600 3.800 3.800 0 0 0 0-7.600zM4.500 20.500a7.500 7.500 0 0 1 15 0", pencil: "M4 20l1-4L16 5l3 3L8 19z", right: "M9.500 6l6 6-6 6",
};
const Draw = ({ name, size = 20 }: { name: Tool; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={DRAW[name]} /></svg>;
const Caret = () => <svg width={9} height={9} viewBox="0 0 10 10" fill="currentColor" aria-hidden><path d="M0 2.500h10L5 8z" /></svg>;
const isTool = (s: string): s is Tool => s in DRAW;
const Tools = ({ of, dim }: { of?: Tool[]; dim?: Tool[] }) => <>{of?.map((t) => <Draw key={t} name={t} />)}{dim?.length ? <span className="cx-dim">{dim.map((t) => <Draw key={t} name={t} />)}</span> : null}</>;

/** Links, mentions and hashtags in the network's own link colour. Only our own elements are made, never HTML from the text. */
const rich = (text: string): ReactNode[] => text.split(/(https?:\/\/\S+|[@#][\p{L}\p{N}_.]*[\p{L}\p{N}_])/gu).map((t, i) => (i % 2 ? <span key={i} className="cx-link">{t}</span> : t));

/** A saved setting in words. Ones that are only an ID on the network can't be read out, so they just say they're chosen. */
const said = (value: unknown) => (typeof value === "boolean" ? (value ? "Yes" : "No") : typeof value === "string" && /^[A-Za-z]+(_[A-Za-z]+)*$/.test(value) ? `${value[0].toUpperCase()}${value.slice(1).toLowerCase().replaceAll("_", " ")}` : "Chosen");

type Props = {
  v: Pick<Shown, "platform" | "platformName" | "body" | "content" | "files" | "account" | "comment"> & { format: string; settings?: Record<string, unknown>; /** The format sends a title along. */ titled: boolean };
  length?: { length: number; max: number };
  /** Clicking the words opens our editor. */
  onEdit?: () => void;
  /** The network's own button picks a time in WePosted. Without this it is only a drawing. */
  onPost?: () => void;
};

/** A version inside the post composer of the network it's for. What each one looks like is in looks.ts. */
export function Composer({ v, length, onEdit, onPost }: Props) {
  const look = lookFor(v.platform, v.format);
  const { content, files } = v;
  const name = v.account?.name || "Your name";
  const handle = v.account?.handle ?? "";
  const thread = v.body === "thread";
  const parts = [...(thread ? (content.parts.length ? content.parts : [""]) : [content.text])];
  const face = <Face account={v.account} name={name} />;
  const fill = (s: string) => s.replace("{handle}", handle || (look.as ? "your channel" : "Select a community"));
  const post = look.go_ && (() => {
    const inside = isTool(look.go_) ? <Draw name={look.go_} size={18} /> : look.go_;
    const cls = `cx-go${look.goAs ? ` ${look.goAs}` : ""}${isTool(look.go_) ? " icon" : ""}`;
    return onPost ? <button type="button" className={cls} title="Pick when it goes out" aria-label={`${isTool(look.go_) ? "Send" : look.go_}: pick when the ${v.platformName} post goes out`} onClick={(e) => { e.stopPropagation(); onPost(); }}>{inside}</button> : <span className={cls} aria-hidden>{inside}</span>;
  })();
  const count = look.count && length && <span className={`cx-count num${length.length > length.max ? " over" : ""}`} aria-hidden>{look.count === "left" ? length.max - length.length : `${length.length.toLocaleString("en-US")}/${length.max.toLocaleString("en-US")}`}</span>;
  const words = (text: string, hint = fill(look.say)) => (text ? <div className="cx-words">{look.prose ? <Markdown text={text} /> : rich(text)}</div> : <div className="cx-words cx-hint">{hint}</div>);
  const frame = (inside: ReactNode, kind = look.roomy ? " roomy" : "") => (
    <div className="cx-wrap">
      <figure className={`cx${look.face ? " square" : ""}${kind}${onEdit ? " opens" : ""}`} style={colours(look)} aria-label={`Your post in ${v.platformName}'s composer`} onClick={onEdit}>{inside}</figure>
      {v.comment && <div className="cx-reply"><span className="meta">First comment</span><p>{rich(v.comment)}</p></div>}
    </div>
  );

  if (look.as === "code") return frame(
    <pre tabIndex={0}><b>POST</b> {handle || "your webhook"}{"\n\n"}{JSON.stringify({ event: "post.published", title: content.title, text: content.text, media: files.map((m) => ({ type: m.kind, alt: m.alt })) }, null, 2)}</pre>);

  if (look.as === "chat") return frame(<>
    <Shots files={files} />
    {look.bar && <div className="cx-bar" aria-hidden><Tools of={look.bar} /></div>}
    <div className="cx-line">{look.lead && isTool(look.lead) && <span aria-hidden><Draw name={look.lead} size={22} /></span>}{words(content.text)}{!look.bar && <span className="cx-tools" aria-hidden><Tools of={look.tools} /></span>}{!look.bar && !look.under && post}</div>
    {look.under && <div className="cx-tools"><span className="cx-end">{post}</span></div>}
    {look.bar && <div className="cx-tools" aria-hidden={!onPost}><Tools of={look.tools} /><span className="cx-end">{post}</span></div>}
  </>, " bar");

  const slot = (s: string) => (s === "logo" ? <img className="cx-logo" src={`/platforms/${v.platform}.svg`} width={24} height={24} alt="" /> : isTool(s) ? <Draw name={s} size={20} /> : <span>{s}</span>);
  const head = look.head && <header className={look.head.mid ? "mid" : undefined}>{look.head.left && <span aria-hidden>{slot(look.head.left)}</span>}{look.head.title && <b aria-hidden>{look.head.title}</b>}<span className="cx-end">{look.head.right && <span aria-hidden>{slot(look.head.right)}</span>}{look.head.go && post}</span></header>;
  const chips = look.chips && <div className="cx-chips" aria-hidden>{look.chips.map(([icon, text, opens]) => <span key={text}>{icon && <Draw name={icon} size={14} />}{fill(text)}{opens && <Caret />}</span>)}</div>;
  const who = <>{look.nameBefore && <span className="cx-sub">{look.nameBefore}</span>}<b>{look.handle && handle ? handle : name}</b>{look.nameAfter && <span className="cx-sub" aria-hidden>{isAfter(look) ? <><Draw name="right" size={12} />{look.nameAfter}</> : look.nameAfter}</span>}</>;
  const shows = content.title ? v.titled || look.title !== undefined : look.title !== undefined;
  const title = shows && <div className={`cx-title${look.big ? " big" : ""}${look.serif ? " serif" : ""}${content.title ? "" : " cx-hint"}`}>{content.title || look.title}</div>;
  // Networks where the picture is the post show an empty space for it until there is one.
  const shots = look.drop !== undefined ? (files.length ? <Shots files={files} /> : <div className="cx-drop"><Draw name={look.dropIcon ?? "image"} size={28} />{look.drop}</div>) : null;
  const cover = look.cover && (files.length ? <Shots files={files.slice(0, 1)} /> : <span className="cx-cover" aria-hidden><Draw name="image" size={16} />{look.cover}</span>);
  const field = (label: string | undefined, inside: ReactNode) => <div className="cx-field">{label && <span className="cx-label" aria-hidden>{label}</span>}{inside}</div>;
  const boxed = Boolean(look.labels || look.boxed || (look.bar && !look.big));
  const bar = look.bar && <div className="cx-bar" aria-hidden><Tools of={look.bar} /></div>;
  const text = <div className={`cx-text${boxed ? " box" : ""}`} tabIndex={0} role="group" aria-label={`${v.platformName} text`}>{boxed && bar}{parts.map((p, i) => <Fragment key={i}>{words(p)}</Fragment>)}{boxed && look.count === "used" && <div className="cx-used">{count}</div>}</div>;
  const tools = (look.tools || look.addTo) && (
    <div className={`cx-tools${look.tint ? " tint" : ""}${look.addTo && look.foot?.wide ? " box" : ""}`}>{look.addTo && look.foot?.wide && <b aria-hidden>{look.addTo}</b>}{look.lead && <span className="cx-lead" aria-hidden>{look.lead}</span>}<Tools of={look.tools} dim={look.dim} />
      <span className="cx-end">{count}{!look.foot && !look.head?.go && post}</span></div>);
  const foot = (look.foot || (!look.tools && !look.head?.go)) && <footer className={look.foot?.wide ? "wide" : undefined}>{look.foot?.left?.map((t) => <span key={t} aria-hidden>{t}</span>)}<span className="cx-end">{look.foot?.clock && <span className="cx-clock" aria-hidden><Draw name="clock" size={20} /></span>}{post}</span></footer>;

  if (look.who === "side") return frame(<>
    {head}
    <div className="cx-thread" tabIndex={0} role="group" aria-label={`${v.platformName} text`}>
      {parts.map((p, i) => <div className="cx-post" key={i}>{face}<div>{(look.nameAfter || look.handle) && <div className="cx-name">{who}</div>}{words(p, i ? "Say more" : look.say)}{i === 0 && <Shots files={files} />}</div></div>)}
      {look.addTo && <div className="cx-post cx-add" aria-hidden>{face}<div className="cx-sub">{look.addTo}</div></div>}
    </div>
    {chips}{tools}{foot}
  </>);

  const about = look.who === "top" && <div className="cx-who">{face}<div><div className="cx-name">{who}{!look.nameAfter && !look.handle && look.foot?.clock && <Caret />}</div>{!look.boxed && chips}{look.boxed && handle && <span className="cx-sub">{name}</span>}</div></div>;
  return frame(<>
    {head}{look.big && !look.who && bar}
    {!look.who && !look.boxed && chips}
    {look.tabs && <div className="cx-tabs" aria-hidden>{look.tabs.map((t, i) => <span key={t} className={i === (look.tabs!.includes("Archive") ? 1 : 0) ? "on" : undefined}>{t}</span>)}</div>}
    {about}{look.boxed && chips}
    {cover}
    {look.big && title}
    {look.big && look.subtitle && <div className="cx-subtitle cx-hint" aria-hidden>{look.subtitle}</div>}
    {shots}
    {!look.big && title && field(look.labels?.title, <div className="cx-text box">{title}</div>)}
    {look.labels ? field(look.labels.text, text) : text}
    {look.drop === undefined && !look.cover && <Shots files={files} />}
    {look.rows?.length ? <ul className="cx-rows">{look.rows.map((r) => { const set = r.key ? v.settings?.[r.key] : undefined; const has = set !== undefined && set !== ""; return <li key={r.label} aria-hidden={!has}><span className={r.icon || r.hint ? undefined : "cx-sub"}>{r.label}</span>{r.icon ? <Draw name={r.icon} size={18} /> : r.hint ? <span className="cx-sub">{has ? said(set) : r.hint}</span> : null}</li>; })}</ul> : null}
    {tools}{foot}
  </>);
}
const isAfter = (l: Look) => l.who === "side";
