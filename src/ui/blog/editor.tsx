"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { addressIsFixed, DESCRIPTION_MAX, relatedTo, slugify, stageOf, TOPICS, type BlogPost, type Card } from "@/core/blog-shared";
import { messageOf } from "@/ui/api";
import { ConfirmButton, Dialog, useToast } from "@/ui/feedback";
import { Icon } from "@/ui/icons";
import site from "@/ui/site.module.css";
import { act, addImage, type PostText } from "./act";
import { Article } from "./article";
import s from "./blog.module.css";
import { opening, Picture } from "./markdown";
import { RichText } from "./rich-text";

const pad = (n: number) => String(n).padStart(2, "0");
/** A moment the way a date field writes it, in this computer's time zone. */
const local = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const zone = () => { const long = new Intl.DateTimeFormat("en-US", { timeZoneName: "long" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value; return `${long} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`; };

/** The address in the text: empty while it follows the title. */
function textOf(p: BlogPost): PostText {
  const made = slugify(p.title), follows = !addressIsFixed(p) && (/^draft-[0-9a-f]{8}$/.test(p.slug) || (made && new RegExp(`^${made}(-\\d+)?$`).test(p.slug)));
  return { title: p.title, description: p.description, body: p.body, topic: p.topic, cover: p.cover, slug: follows ? "" : p.slug };
}

export function Editor({ post, others, live }: { post: BlogPost; others: Card[]; live: string[] }) {
  const [text, setText] = useState<PostText>(() => textOf(post));
  const [meta, setMeta] = useState(post); // what the server knows
  const [saved, setSaved] = useState(() => JSON.stringify(textOf(post)));
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [now, setNow] = useState(0); // 0 until the browser has taken over: times are in its time zone
  const [open, setOpen] = useState<"schedule" | "settings" | "preview" | null>(null);
  const toast = useToast();
  const coverFile = useRef<HTMLInputElement>(null);

  const stage = stageOf(meta, now || Date.parse(post.updatedAt)), json = JSON.stringify(text), dirty = json !== saved;
  const latest = useRef({ text, json, saved, stage });
  useEffect(() => { latest.current = { text, json, saved, stage }; });
  const set = (x: Partial<PostText>) => setText((t) => ({ ...t, ...x }));
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 10_000); return () => clearInterval(t); }, []);

  // A planned post can go out while this is open. Its address stays as it is from then on.
  useEffect(() => {
    if (stage !== "live" || latest.current.text.slug) return;
    setText((t) => ({ ...t, slug: meta.slug }));
    setSaved((j) => JSON.stringify({ ...JSON.parse(j), slug: meta.slug }));
  }, [stage, meta.slug]);

  // One save at a time. A second one waits for the first, so an older text never lands on top of a newer one.
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const save = useCallback((auto: boolean): Promise<boolean> => {
    const go = async () => {
      const sent = latest.current;
      if (sent.json === sent.saved) return true;
      setBusy("save");
      try {
        const p = await act({ do: "save", id: post.id, post: { ...sent.text, auto } });
        setMeta(p); setSaved(sent.json); latest.current.saved = sent.json; setProblem(null);
        return true;
      } catch (e) { setProblem(messageOf(e)); return false; } finally { setBusy(null); }
    };
    const next = line.current.then(go, go);
    line.current = next;
    return next;
  }, [post.id]);

  // Drafts and planned posts save themselves two seconds after the last change. If that fails, it tries again after the next one, or in 20 seconds.
  useEffect(() => {
    if (stage === "live" || !dirty || busy) return;
    const t = setTimeout(() => void save(true), problem ? 20_000 : 2000);
    return () => clearTimeout(t);
    // `problem` only sets how long to wait
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [json, dirty, stage, busy, save]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (latest.current.json !== latest.current.saved) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  async function change(name: string, what: { do: "publish" | "unpublish" } | { do: "schedule"; at: string }, said: (p: BlogPost) => string) {
    if (!(await save(false))) return false;
    setBusy(name);
    try {
      const p = await act({ ...what, id: post.id });
      setMeta(p); setNow(Date.now()); setProblem(null); toast(said(p));
      // From now on its address stays as it is.
      if (addressIsFixed(p)) { const t = { ...latest.current.text, slug: p.slug }; setText(t); setSaved(JSON.stringify(t)); }
      return true;
    } catch (e) { setProblem(messageOf(e)); return false; } finally { setBusy(null); }
  }
  const publish = () => change("publish", { do: "publish" }, () => "It's on the blog now.");
  const unpublish = () => change("unpublish", { do: "unpublish" }, () => (stage === "live" ? "It's off the blog, and a draft again." : "It's a draft again. Nothing will go out."));
  async function upload(file: File): Promise<string | null> {
    setBusy("picture");
    try { return await addImage(file); } catch (e) { toast(messageOf(e), true); return null; } finally { setBusy(null); }
  }
  async function remove() {
    await act({ do: "delete", id: post.id });
    latest.current.json = latest.current.saved; // nothing left to warn about
    window.location.assign("/blog-editor");
    await new Promise(() => {});
  }
  async function leave(e: React.MouseEvent<HTMLAnchorElement>) {
    if (!dirty || stage === "live" || e.ctrlKey || e.metaKey || e.shiftKey) return; // a live post asks first
    e.preventDefault();
    const to = e.currentTarget.href;
    await save(true);
    window.location.assign(to);
  }

  const made = slugify(text.title), address = text.slug || (made && new RegExp(`^${made}(-\\d+)?$`).test(meta.slug) ? meta.slug : made) || meta.slug;
  const where = busy === "save" ? "Saving…" : problem && dirty ? "Not saved" : dirty ? (stage === "live" ? "Changes not live yet" : "Not saved yet") : stage === "live" ? "Up to date" : "Saved";
  const left = DESCRIPTION_MAX - text.description.trim().length;
  return (
    <div className={s.screen}>
      <div className={s.bar}>
        <a className="btn small ghost" href="/blog-editor" onClick={leave}><Icon name="left" size={16} />All posts</a>
        <div className={s.status} role="status"><b>{stage === "live" ? "Published" : stage === "scheduled" ? `Scheduled${now ? ` for ${when(meta.publishedAt!)}` : ""}` : "Draft"}</b><span className="muted">{where}</span></div>
        <span className={s.grow} />
        <button type="button" className="btn small ghost" onClick={() => setOpen("settings")}>Post settings</button>
        <button type="button" className="btn small" onClick={() => setOpen("preview")}>Preview</button>
        {stage === "live" ? <>
          <a className="btn small" href={`/blog/${meta.slug}`} target="_blank">View post</a>
          <button type="button" className="btn small" disabled={!!busy} onClick={unpublish}>Unpublish</button>
          <button type="button" className="btn small primary" disabled={!!busy || !dirty} onClick={async () => { if (await save(false)) toast("Updated. Readers see your changes now."); }}>Update</button>
        </> : <>
          {stage === "scheduled" && <button type="button" className="btn small" disabled={!!busy} onClick={unpublish}>Unschedule</button>}
          <button type="button" className="btn small" disabled={!!busy} onClick={() => setOpen("schedule")}>{stage === "scheduled" ? "Change time" : "Schedule"}</button>
          <button type="button" className="btn small primary" disabled={!!busy} onClick={publish}>{busy === "publish" ? "Publishing…" : "Publish now"}</button>
        </>}
      </div>
      {problem && <p className={s.problem} role="alert">{problem}</p>}

      <div className={site.site}><div className={s.paper}>
        <div className={s.picks}>
          <select className="chip" aria-label="Topic" value={text.topic} onChange={(e) => set({ topic: e.target.value })}><option value="">Add a topic</option>{TOPICS.map((t) => <option key={t}>{t}</option>)}</select>
          {!text.cover && <button type="button" className="chip" disabled={!!busy} onClick={() => coverFile.current?.click()}><Icon name="image" size={16} />{busy === "picture" ? "Adding…" : "Add a cover"}</button>}
          <input ref={coverFile} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; const src = f && (await upload(f)); if (src) set({ cover: src }); }} />
        </div>
        {text.cover && <div className={s.cover}><Picture src={text.cover} alt="Cover" sizes="720px" eager /><div className={s.over}><button type="button" className="btn small" disabled={!!busy} onClick={() => coverFile.current?.click()}>Change</button><button type="button" className="btn small" onClick={() => set({ cover: "" })}>Remove</button></div></div>}
        <textarea className={s.title} rows={1} aria-label="Title" placeholder="Title" maxLength={300} value={text.title} onChange={(e) => set({ title: e.target.value.replace(/\s*\n\s*/g, " ") })} />
        <textarea className={s.dek} rows={1} aria-label="One-line summary" placeholder="Add a one-line summary" maxLength={1000} value={text.description} onChange={(e) => set({ description: e.target.value.replace(/\s*\n\s*/g, " ") })} />
        <RichText initial={post.body} onChange={(body) => set({ body })} onImage={upload} />
      </div></div>

      {open === "schedule" && <Schedule from={stage === "scheduled" ? meta.publishedAt : null} busy={busy === "schedule"} onClose={() => setOpen(null)} go={(at) => change("schedule", { do: "schedule", at }, (p) => `It goes out by itself on ${when(p.publishedAt!)}.`)} problem={problem} />}
      {open === "settings" && <Dialog title="Post settings" onClose={() => setOpen(null)}>
        <div className="field"><label htmlFor="address">Web address</label><input id="address" value={text.slug} placeholder={address} onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-") })} onBlur={() => { if (addressIsFixed(meta) && !slugify(text.slug)) set({ slug: meta.slug }); }} />
          <span className="help">weposted.app/blog/{slugify(address)}. {addressIsFixed(meta) ? "If you change it, the old address leads to the new one." : text.slug ? "Empty it to follow the title again." : "It follows the title until the post is out."}</span></div>
        <div className="field"><span className="label">On Google</span><div className={s.google}><small>weposted.app › blog › {slugify(address)}</small><b>{text.title || "Title"}</b><span>{(text.description || opening(text.body, DESCRIPTION_MAX) || "Your summary shows here.").slice(0, DESCRIPTION_MAX + 40)}</span></div>
          <span className={left < 0 ? "help err" : "help"}>{!text.description.trim() ? "No summary yet, so this is how the post begins." : left < 0 ? `The summary is ${-left} characters too long. Google cuts the end off.` : `The summary is ${DESCRIPTION_MAX - left} characters. ${left} left before Google cuts it.`}</span></div>
        <div className="foot"><ConfirmButton title="Delete this post?" confirm="Delete post" action={remove} body={stage === "live" ? "It comes off the blog straight away. You can't get it back." : "You can't get it back."}>Delete post</ConfirmButton><button type="button" className="btn primary" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Done</button></div>
      </Dialog>}
      {open === "preview" && <Preview onClose={() => setOpen(null)}><Article {...text} publishedAt={meta.publishedAt ?? new Date().toISOString()} updatedAt={stage === "live" ? meta.updatedAt : null} related={relatedTo({ slug: meta.slug, topic: text.topic }, others)} live={live} /></Preview>}
    </div>
  );
}

function Schedule({ from, busy, problem, go, onClose }: { from: string | null; busy: boolean; problem: string | null; go: (at: string) => Promise<boolean>; onClose: () => void }) {
  const [at, setAt] = useState(() => { if (from) return local(new Date(from)); const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return local(d); });
  const time = new Date(at), year = new Date(Date.now() + 365 * 86400_000);
  const wrong = Number.isNaN(+time) ? "Pick a date and a time." : +time <= Date.now() ? "That time has passed. Pick one that's still ahead." : time > year ? "Pick a time within the next year." : null;
  return (
    <Dialog title={from ? "Change the time" : "Schedule this post"} onClose={onClose}>
      <form className="section" onSubmit={async (e) => { e.preventDefault(); const d = e.currentTarget.closest("dialog"); if (!wrong && (await go(time.toISOString()))) d?.close(); }}>
        <div className="field"><label htmlFor="at">Date and time</label><input id="at" type="datetime-local" required value={at} min={local(new Date())} max={local(year)} onChange={(e) => setAt(e.target.value)} aria-describedby="at-help" />
          <span id="at-help" className={wrong || problem ? "help err" : "help"}>{wrong ?? problem ?? `Your time zone: ${zone()}. It goes out by itself, and you can keep changing it until then.`}</span></div>
        <div className="foot"><button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Cancel</button><button className="btn primary" disabled={busy || !!wrong}>{busy ? "Saving…" : from ? "Save time" : "Schedule"}</button></div>
      </form>
    </Dialog>
  );
}

/** The post as readers will see it, over the whole screen, with changes that aren't saved yet. */
function Preview({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const button = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null, root = document.documentElement, screen = document.querySelector<HTMLElement>(`.${s.screen}`);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    button.current?.focus(); root.style.overflow = "hidden"; if (screen) screen.inert = true;
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); root.style.overflow = ""; if (screen) screen.inert = false; from?.focus({ preventScroll: true }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(
    <div className={s["over-all"]} role="dialog" aria-modal="true" aria-label="Preview">
      <div className={s.bar}><span className={s.status}><b>Preview</b><span className="muted">Only you can see this.</span></span><span className={s.grow} /><button ref={button} type="button" className="btn small primary" onClick={onClose}>Close preview</button></div>
      {/* Links inside the post work. The rest would leave the page with changes that aren't saved. */}
      <div ref={panel} className={site.site} onClickCapture={(e) => { const a = (e.target as Element).closest("a"); if (!a) return; e.preventDefault(); const id = a.getAttribute("href")!.match(/^#(.+)/)?.[1]; if (id) panel.current?.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView(); }}>{children}</div>
    </div>, document.body);
}
