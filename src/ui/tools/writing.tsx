"use client";
// The tools for posts: the formatter, the counter with its thread splitter, and the LinkedIn preview.
import { useEffect, useRef, useState } from "react";
import { listed, plain, splitThread, styled, type Style } from "@/core/tool-work";
import { countChars, countGraphemes, countMastodon, countX } from "@/platforms/text";
import s from "../site.module.css";
import { Check, CopyButton, Field, Pick, Tool } from "./parts";
import t from "./tools.module.css";

const STYLES: [Style, string][] = [["bold", "Bold"], ["italic", "Italic"], ["boldItalic", "Bold italic"], ["serif", "Bold serif"], ["mono", "Typewriter"], ["underline", "Underline"], ["strike", "Strike through"]];

export function LinkedInFormatter({ limit }: { limit: number }) {
  const [text, setText] = useState(""), box = useRef<HTMLTextAreaElement>(null), chars = countChars(text);
  /** Changes what is selected, or everything when nothing is. Goes through the browser's own editing, so Ctrl+Z takes it back. */
  const change = (by: (x: string) => string, lines?: boolean) => {
    const el = box.current!;
    let from = el.selectionStart, to = el.selectionEnd;
    if (from === to) { from = 0; to = el.value.length; }
    else if (lines) { from = el.value.lastIndexOf("\n", from - 1) + 1; const end = el.value.indexOf("\n", to - 1); to = end < 0 ? el.value.length : end; }
    if (from === to) { el.focus(); return; }
    const next = by(el.value.slice(from, to));
    el.focus(); el.setSelectionRange(from, to);
    if (!document.execCommand("insertText", false, next)) setText(el.value.slice(0, from) + next + el.value.slice(to));
    requestAnimationFrame(() => el.setSelectionRange(from, from + next.length));
  };
  return (
    <Tool>
      <div className={t.wide}>
        <div className={t.row} role="group" aria-label="Format the selected text">
          {STYLES.map(([id, name]) => <Pick key={id} onClick={() => change((x) => styled(x, id))}><span aria-hidden>{styled(name, id)}</span><span className="sr">{name}</span></Pick>)}
          <Pick onClick={() => change((x) => listed(x, "bullets"), true)}>• List</Pick><Pick onClick={() => change((x) => listed(x, "numbers"), true)}>1. List</Pick><Pick onClick={() => change(plain)}>Plain</Pick>
        </div>
        <div className={t.field}><label htmlFor="lf-text">Your post</label><textarea ref={box} id="lf-text" className={t.tall} rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write or paste your post. Then select a few words and press a button above." aria-describedby="lf-more" /></div>
        <div className={t.row}><span id="lf-more" className={chars > limit ? t.bad : t.hint}>{chars.toLocaleString("en-US")} of {limit.toLocaleString("en-US")} characters{chars > limit ? ". Too long for LinkedIn" : ""}</span><span className={t.push}><CopyButton text={text} disabled={!text.trim()} /></span></div>
      </div>
    </Tool>
  );
}

export type Limit = { id: string; name: string; limit: number };
const MEASURE: Record<string, (x: string) => number> = { x: countX, bluesky: countGraphemes, mastodon: countMastodon };
const THREADS = ["x", "bluesky", "mastodon"];

export function CharacterCounter({ channels }: { channels: Limit[] }) {
  const [text, setText] = useState(""), [on, setOn] = useState("x"), [numbered, setNumbered] = useState(true);
  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length, to = channels.find((c) => c.id === on)!, measure = MEASURE[on], long = measure(text.trim()) > to.limit;
  const posts = long ? splitThread(text, measure, to.limit, numbered) : [];
  return (
    <Tool>
      <div><Field label="Your text" value={text} onChange={setText} many className={t.tall} placeholder="Write or paste your post here." max={200_000} />
        <p className={t.hint} aria-live="polite">{countChars(text).toLocaleString("en-US")} characters, {words.toLocaleString("en-US")} {words === 1 ? "word" : "words"}</p></div>
      <div><ul className={t.lines}>{channels.map((c) => {
        const n = (MEASURE[c.id] ?? countChars)(text), over = n > c.limit;
        return <li key={c.id} data-over={over || undefined}><img src={`/platforms/${c.id}.svg`} width={24} height={24} alt="" /><b>{c.name}</b><span className={t.num}>{over ? `${(n - c.limit).toLocaleString("en-US")} too many` : `${(c.limit - n).toLocaleString("en-US")} left`}</span><span className={t.bar} aria-hidden><i style={{ width: `${Math.min(100, (n / c.limit) * 100)}%` }} /></span></li>;
      })}</ul></div>
      <div className={t.wide}>
        <div className={t.row}><span className={t.name}>Split into a thread for</span>{channels.filter((c) => THREADS.includes(c.id)).map((c) => <Pick key={c.id} on={c.id === on} onClick={() => setOn(c.id)}><img src={`/platforms/${c.id}.svg`} width={16} height={16} alt="" />{c.name}</Pick>)}<Check on={numbered} set={setNumbered}>Number the posts</Check></div>
        {posts.length ? <ol className={t.posts}>{posts.map((p, i) => <li key={i}><p>{p}</p><CopyButton small text={p} label={`Copy post ${i + 1}`} /><small>{measure(p)} of {to.limit}</small></li>)}</ol>
          : <p className={t.hint}>{text.trim() ? `This fits in one post on ${to.name}.` : `Text longer than ${to.limit} characters is cut into posts that fit.`}</p>}
      </div>
    </Tool>
  );
}

const SAMPLE = "We lost a customer last week because of a bug we already knew about.\n\nIt was on our list. Number 14.\n\nNobody had told us it cost them an hour every Monday, and we never asked.\n\nSo now each bug on the list has a second line: who it hurts, and how often. It changed the order of almost everything.";

export function LinkedInPreview({ limit }: { limit: number }) {
  const [text, setText] = useState(""), [name, setName] = useState(""), [line, setLine] = useState(""), [pic, setPic] = useState(""), [phone, setPhone] = useState(false), [all, setAll] = useState(false), [cut, setCut] = useState(false);
  const words = useRef<HTMLParagraphElement>(null), shown = text || SAMPLE, chars = countChars(text);
  useEffect(() => () => { if (pic) URL.revokeObjectURL(pic); }, [pic]);
  // Whether there is more than the three lines depends on the width, so it is measured and not guessed.
  useEffect(() => {
    const el = words.current;
    if (!el || all) return;
    const look = () => setCut(el.scrollHeight > el.clientHeight + 2);
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, [shown, phone, all]);
  return (
    <Tool>
      <div>
        <Field label="Your post" value={text} onChange={(v) => { setText(v); setAll(false); }} many className={t.tall} placeholder="Write or paste your post. Until then you see an example." />
        <p className={chars > limit ? t.bad : t.hint}>{chars.toLocaleString("en-US")} of {limit.toLocaleString("en-US")} characters{chars > limit ? ". Too long for LinkedIn" : ""}</p>
        <div className={t.two}><Field label="Your name" value={name} onChange={setName} placeholder="Alex Morgan" max={80} /><Field label="Your headline" value={line} onChange={setLine} placeholder="Founder, making a small tool" max={220} /></div>
        <div className={t.field}><label htmlFor="lp-pic">A picture, if the post has one</label><input id="lp-pic" type="file" accept="image/*" onChange={(e) => setPic(e.target.files?.[0] ? URL.createObjectURL(e.target.files[0]) : "")} /><small>It stays in your browser.</small></div>
      </div>
      <div>
        <div className={t.head}><h2>In the feed</h2><div className={t.row}><Pick on={!phone} onClick={() => setPhone(false)}>Computer</Pick><Pick on={phone} onClick={() => setPhone(true)}>Phone</Pick></div></div>
        <div className={t.feed} data-phone={phone || undefined}>
          <div className={t.who}><span aria-hidden>{(name.trim() || "A")[0].toUpperCase()}</span><div><b>{name || "Alex Morgan"}</b><small>{line || "Founder, making a small tool"}</small><small>Now</small></div></div>
          <div className={t.say}><p ref={words} data-cut={all ? undefined : true}>{shown}</p>{!all && cut && <button type="button" onClick={() => setAll(true)}>…more</button>}{all && <button type="button" className={t.less} onClick={() => setAll(false)}>Show less</button>}</div>
          {pic && <img src={pic} alt="The picture you chose" />}
          <div className={t.acts} aria-hidden><span>Like</span><span>Comment</span><span>Repost</span><span>Send</span></div>
        </div>
        <p className={t.hint}>{cut && !all ? "Only the lines above “more” are read by everyone who scrolls past." : all ? "This is the whole post." : "The whole post shows without “more”."}</p>
      </div>
    </Tool>
  );
}
