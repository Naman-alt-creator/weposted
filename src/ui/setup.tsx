"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, messageOf } from "./api";
import { TONES } from "./editor/assist";
import { Preview } from "./editor/preview";
import { Publish } from "./editor/publish";
import { useAction } from "./feedback";
import { Glyph } from "./icons";
import { takeIdea, takeLink } from "./idea";
import type { Account, Brand, PlatformInfo, Post, Slot, Version, Workspace } from "./types";
import { Words } from "./words";

const go = (step: string) => `/onboarding?step=${step}`;

/** Makes the workspace with sensible answers, so nobody starts with a form. Both can be changed in step 4. */
export function Begin({ name, next }: { name: string; next?: string }) {
  const router = useRouter();
  const [wrong, setWrong] = useState("");
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api("POST", "/workspace", { name, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" })
      .catch(() => api("POST", "/workspace", { name, timezone: "UTC" })) // the browser's name for its timezone may be unknown to the server
      .then(() => router.replace(next ?? go("channels")), (e) => setWrong(messageOf(e)));
  }, [name, next, router]);
  return wrong ? <div className="banner failed" role="alert"><span>{wrong}</span><button type="button" className="btn small" onClick={() => location.reload()}>Try again</button></div> : <p className="muted" role="status">Setting up your workspace…</p>;
}

const Foot = ({ back, children }: { back?: string; children: React.ReactNode }) => <div className="foot">{back ? <Link className="btn ghost" href={go(back)}>Back</Link> : <span />}<div className="actions">{children}</div></div>;

export function WebsiteStep({ brand, pillars }: { brand: Brand; pillars: string[] }) {
  const [v, setV] = useState({ website: brand.website ?? "", about: brand.about, audience: brand.audience, tone: brand.tone, topics: pillars });
  const [read, setRead] = useState(Boolean(brand.about || brand.audience || brand.tone));
  const [note, setNote] = useState("");
  const { busy, run } = useAction();
  const router = useRouter();
  const learn = (website = v.website) => run("learn", async () => {
    setNote("");
    try {
      const r = await api<{ website: string; about: string; audience: string; tone: string; topics: string[] }>("POST", "/brand/learn", { website });
      setV((x) => ({ website: r.website, about: r.about || x.about, audience: r.audience || x.audience, tone: r.tone || x.tone, topics: r.topics.length ? r.topics.slice(0, 3) : x.topics }));
      setNote(r.about && r.audience && r.tone ? "Filled in from your website. Fix anything that's off." : "Your website didn't say everything. Fill in what's missing, or leave it.");
    } catch (e) { setNote(`${messageOf(e)} Add your website instead, or describe it yourself below.`); }
    setRead(true);
  });
  // A page pasted on the landing page: they already asked for it to be read.
  useEffect(() => { const link = takeLink(); if (link) { setV((x) => ({ ...x, website: link })); learn(link); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const area = (key: "about" | "audience" | "tone", label: string, placeholder: string, max: number) => <div className="field"><label htmlFor={key}>{label}</label><textarea id={key} rows={2} style={{ minHeight: 64 }} maxLength={max} placeholder={placeholder} value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} /></div>;
  return (
    <form className="section" style={{ gap: 24 }} onSubmit={(e) => { e.preventDefault(); if (!read && v.website.trim()) { learn(); return; } run("save", async () => {
      await Promise.all([api("PATCH", "/brand", { website: v.website.trim() || null, about: v.about, audience: v.audience, tone: v.tone }), ...(v.topics.join() !== pillars.join() ? [api("PATCH", "/workspace", { pillars: v.topics })] : [])]);
      router.push(go("preferences"));
    }); }}>
      <div className="field"><label htmlFor="site">Website address</label><div className="inline"><input id="site" autoFocus maxLength={500} value={v.website} placeholder="yoursite.com" onChange={(e) => setV({ ...v, website: e.target.value })} /><button type="button" className={`btn${read ? "" : " primary"}`} disabled={!!busy || v.website.trim().length < 3} onClick={() => learn()}>{busy === "learn" ? "Reading…" : read ? "Read again" : "Read it"}</button></div>
        <span className="help">WePosted reads that one page and nothing else.</span></div>
      {note && <div className="note" role="status">{note}</div>}
      {read ? <div className="section arrive" style={{ gap: 20 }}>{area("about", "What you do", "I run a two-person bakery and write about small business", 2000)}{area("audience", "Who it's for", "Other shop owners in their first few years", 1000)}{area("tone", "How you sound", "Plain and warm. Short sentences. No hype.", 1000)}</div>
        : <div><button type="button" className="link" onClick={() => setRead(true)}>No website? Describe it yourself</button></div>}
      <Foot back="channels"><Link className="btn ghost" href={go("preferences")}>Skip for now</Link>{read && <button className="btn primary" disabled={!!busy}>{busy === "save" ? "Saving…" : "Looks right, continue"}</button>}</Foot>
    </form>
  );
}

// Weekdays for each pace. Times start at 9:00 until there are enough results to suggest better ones.
const PACES: [string, number[]][] = [["1 a week", [2]], ["3 a week", [1, 3, 5]], ["5 a week", [1, 2, 3, 4, 5]], ["Daily", [0, 1, 2, 3, 4, 5, 6]]];
export function PreferencesStep({ brand, workspace, slots }: { brand: Brand; workspace: Workspace; slots: Slot[] }) {
  const [name, setName] = useState(workspace.name);
  const [pillars, setPillars] = useState(workspace.pillars);
  const [tones, setTones] = useState(brand.tones);
  const [avoid, setAvoid] = useState(brand.bannedWords);
  const [pace, setPace] = useState<string | null>(null);
  const { busy, run } = useAction();
  const router = useRouter();
  const save = () => run("save", async () => {
    const days = PACES.find(([p]) => p === pace)?.[1];
    await Promise.all([api("PATCH", "/workspace", { name, pillars }), api("PATCH", "/brand", { tones, bannedWords: avoid }), ...(days ? [api("PUT", "/queue", { slots: days.map((weekday) => ({ weekday, time: "09:00", platform: null })) })] : [])]);
    router.push(go("first-post"));
  });
  return (
    <form className="section" style={{ gap: 28 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="field"><label htmlFor="w-name">Workspace name</label><input id="w-name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></div>
      <Words id="topics" label="Topics" help="Your content pillars: the few things you keep coming back to. Press Enter to add one." placeholder="Building in public" value={pillars} onChange={setPillars} />
      <div className="field"><span className="label" id="p-tone">Tone</span><div className="chips" role="group" aria-labelledby="p-tone">{TONES.map((t) => <button key={t} type="button" className="chip" aria-pressed={tones.includes(t)} onClick={() => setTones(tones.includes(t) ? tones.filter((x) => x !== t) : [...tones, t])}>{t}</button>)}</div></div>
      <div className="field"><span className="label" id="p-pace">How often</span><div className="chips" role="group" aria-labelledby="p-pace">{PACES.map(([p]) => <button key={p} type="button" className="chip" aria-pressed={pace === p} onClick={() => setPace(pace === p ? null : p)}>{p}</button>)}</div>
        <span className="help">{pace ? "Your queue gets a 9:00 slot on those days. You can move them in Settings." : slots.length ? `Your queue has ${slots.length} times a week now. Pick a pace to change it.` : "Sets the times your queue fills."}</span></div>
      <Words id="p-avoid" label="Never say" help="Optional. WePosted warns you if one appears." placeholder="Add a word" value={avoid} onChange={setAvoid} />
      <div className="note"><b>Before anything goes out</b><span>You approve every post. WePosted never publishes on its own, and never sends messages or comments for you.</span></div>
      <Foot back="website"><button className="btn primary" disabled={!!busy || !name.trim()}>{busy ? "Saving…" : "Continue"}</button></Foot>
    </form>
  );
}

export function FirstPost({ accounts, platforms, workspace, brand }: { accounts: Account[]; platforms: PlatformInfo[]; workspace: Workspace; brand: Brand }) {
  const [idea, setIdea] = useState("");
  const [post, setPost] = useState<Post | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const { busy, run } = useAction();
  const router = useRouter();
  useEffect(() => { const kept = takeIdea(); if (kept) setIdea(kept); }, []);
  const mine = platforms.filter((p) => accounts.some((a) => a.platform === p.id));
  const targets = (mine.length ? mine : platforms).slice(0, 3).map((p) => p.id);
  const make = () => run("write", async () => {
    const draft = await api<{ title?: string; body: string }>("POST", "/ai/generate", { prompt: idea });
    const made = await api<Post>("POST", "/posts", { ...draft, ...(workspace.pillars[0] ? { pillar: workspace.pillars[0] } : {}) });
    await api("POST", `/posts/${made.id}/adapt`, { platforms: targets });
    setPost(await api<Post>("GET", `/posts/${made.id}`));
  });
  const done = [accounts.length ? `${accounts.length} ${accounts.length === 1 ? "channel" : "channels"} connected` : "", brand.about || brand.tone || brand.tones.length ? "Voice saved" : "", workspace.pillars.length ? `${workspace.pillars.length} ${workspace.pillars.length === 1 ? "topic" : "topics"}` : ""].filter(Boolean);
  const words = (v: Version) => v.lengths.length === 1 && `${v.lengths[0].length.toLocaleString("en-US")} / ${v.lengths[0].max.toLocaleString("en-US")}`;
  if (!post) return (
    <form className="section" style={{ gap: 24 }} onSubmit={(e) => { e.preventDefault(); make(); }}>
      {done.length > 0 && <ul className="actions meta" style={{ gap: 16 }}>{done.map((d) => <li key={d}><span className="ok">✓</span> {d}</li>)}</ul>}
      <div className="field"><label htmlFor="idea">What happened lately that&apos;s worth sharing?</label><textarea id="idea" autoFocus style={{ minHeight: 140 }} maxLength={20000} value={idea} placeholder="We cut half the features from our calendar and more people use it now" onChange={(e) => setIdea(e.target.value)} />
        <span className="help">Rough notes are fine. WePosted writes it up and adapts it for {targets.map((id) => platforms.find((p) => p.id === id)!.name).join(", ").replace(/, ([^,]*)$/, " and $1")}.</span></div>
      <Foot back="preferences"><Link className="btn ghost" href="/compose">Skip to my workspace</Link><button className="btn primary" disabled={!!busy || idea.trim().length < 3}>{busy ? "Writing…" : "Write my first post"}</button></Foot>
    </form>
  );
  return (
    <div className="section" style={{ gap: 24 }}>
      <div className="grid arrive" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", alignItems: "start" }}>{post.versions.map((v) => {
        const p = platforms.find((x) => x.id === v.platform)!;
        const f = p.formats.find((x) => x.id === v.format) ?? p.formats[0];
        return <div className="section" key={v.id}><div className="between"><span className="actions"><Glyph id={p.id} name={p.name} size="s" /><b style={{ fontWeight: 500 }}>{p.name}</b></span><Link className="link" href={`/compose/${post.id}?version=${v.id}`}>Edit</Link></div>
          <Preview v={{ platform: p.id, platformName: p.name, body: f.body, content: v.content, files: v.media, account: v.account, folds: false, mediaFirst: f.media.min > 0, article: f.needsTitle && f.body === "single" }} under={<><span>{f.name}</span><span className="num">{words(v)}</span></>} /></div>;
      })}</div>
      <p className="meta">Check the facts before it goes out. This was written from your notes and your brand voice, and nothing else.</p>
      <Foot><button type="button" className="btn" onClick={() => router.push(`/compose/${post.id}`)}>Save as draft</button>{accounts.length ? <button type="button" className="btn primary" onClick={() => setScheduling(true)}>Approve and schedule</button> : <Link className="btn primary" href="/channels">Connect a channel to publish it</Link>}</Foot>
      {scheduling && <Publish versions={post.versions} timezone={workspace.timezone} before={async () => {}} onClose={() => setScheduling(false)} onDone={async () => { router.push("/queue"); router.refresh(); }} />}
    </div>
  );
}
