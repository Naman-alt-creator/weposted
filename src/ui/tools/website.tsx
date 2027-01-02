"use client";
// The tools for a website: share tags, robots.txt, structured data and llms.txt.
import { useState } from "react";
import { askRobots, checkLlms, judgeTags, llmsText, pathOfAddress, ROBOTS, robotsProblems, SCHEMAS, schemaCode, shareTags, type LlmsLink, type PageTags, type Share } from "@/core/tool-work";
import { Icon } from "../icons";
import s from "../site.module.css";
import { Ask, CopyButton, Field, Findings, Out, Pick, Tool, useRead } from "./parts";
import t from "./tools.module.css";

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "example.com"; } };
type Size = { width: number; height: number } | "broken" | null;

export function OpenGraphChecker() {
  const { busy, error, read } = useRead<PageTags>("tags"), [found, setFound] = useState<PageTags | null>(null), [size, setSize] = useState<Size>(null);
  const [x, setX] = useState<Share>({ title: "", description: "", url: "", image: "", site: "" }), set = (k: keyof Share) => (v: string) => { setX((o) => ({ ...o, [k]: v })); if (k === "image") setSize(null); };
  const open = async (url: string) => {
    const p = await read(url);
    if (!p) return;
    setSize(null); setFound(p);
    setX({ title: p.og.title || p.title, description: p.og.description || p.description, url: p.og.url || p.url, image: p.og.image, site: p.og.site_name });
  };
  const good = /^https?:\/\//i.test(x.image), any = Boolean(x.title || x.description || x.image), at = host(x.url), broken = size === "broken";
  const Picture = ({ measure }: { measure?: boolean }) => good && !broken ? <img key={x.image} className={t.pic} src={x.image} alt="The picture that is shared" referrerPolicy="no-referrer" onLoad={measure ? (e) => setSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight }) : undefined} onError={measure ? () => setSize("broken") : undefined} /> : <div className={t.pic}>{broken ? "The picture didn’t load" : "No picture"}</div>;
  return (
    <Tool>
      <div className={t.wide}><Ask label="The page to check" go="Check the page" busy={busy} error={error} onGo={open} hint="Or leave it empty and write the tags for a new page below." /></div>
      <div className={t.wide}>
        <div className={t.cards}>
          <div><span className={t.name}>On LinkedIn and Facebook</span><div className={t.link}>{Picture({ measure: true })}<div><b>{x.title || "The title of your page"}</b><small>{at}</small></div></div></div>
          <div><span className={t.name}>In Google</span><div className={t.google}><small>{at}</small><b>{found?.title || x.title || "The title of your page"}</b><p>{found?.description || x.description || "The description of your page. Google often picks a sentence from the page instead."}</p></div><small className={t.hint}>A guide: each app draws its own, and changes it now and then.</small></div>
        </div>
      </div>
      <div>
        {found && <><div className={t.head}><h2>What we found</h2></div><Findings list={judgeTags(found, x.image === found.og.image ? size : null)} /></>}
        <Field label="Title" value={x.title} onChange={set("title")} placeholder="The title of your page" hint={x.title ? `${x.title.length} characters. Google usually cuts after about 60.` : undefined} max={300} />
        <Field label="Description" value={x.description} onChange={set("description")} many placeholder="One or two sentences that say what people get." hint={x.description ? `${x.description.length} characters. Google usually cuts after about 160.` : undefined} max={1000} />
        <Field label="Address of the page" value={x.url} onChange={set("url")} type="url" placeholder="https://example.com/page" max={2000} />
        <Field label="Address of the picture" value={x.image} onChange={set("image")} type="url" placeholder="https://example.com/share.png" hint="1200 by 630 pixels suits LinkedIn, Facebook and X." error={x.image && !good ? "Write it in full, starting with https://." : undefined} max={2000} />
      </div>
      <div><Out title="Tags for the page’s head" text={any ? shareTags(x) : ""} empty="Check a page or fill in the fields, and the tags appear here." label="Copy the tags" /></div>
    </Tool>
  );
}

export function RobotsChecker() {
  const { busy, error, read } = useRead<{ url: string; text: string | null }>("robots"), [txt, setTxt] = useState<string>(ROBOTS.noTraining.text), [path, setPath] = useState("/"), [note, setNote] = useState("This is an example. Open your own file, or start from one of these.");
  const open = async (url: string) => {
    const f = await read(url);
    if (!f) return;
    setTxt(f.text ?? "");
    setNote(f.text === null ? `There is no file at ${f.url}, so everyone may read everything.` : `Opened ${f.url}. You can change it here and see what that does.`);
    if (/^(https?:\/\/)?[^/]+\/./i.test(url.trim()) && !/robots\.txt$/i.test(url.trim())) setPath(pathOfAddress(url));
  };
  const problems = robotsProblems(txt);
  return (
    <Tool>
      <div className={t.wide}><Ask label="Your website, or one of its pages" go="Open robots.txt" busy={busy} error={error} onGo={open} /></div>
      <div>
        <p className={t.hint} aria-live="polite">{note}</p>
        <div className={t.row}>{Object.entries(ROBOTS).map(([id, r]) => <Pick key={id} on={txt === r.text} onClick={() => { setTxt(r.text); setNote("Put your own sitemap’s address in the last line, if the file has one."); }}>{r.name}</Pick>)}</div>
        <Field label="robots.txt" value={txt} onChange={setTxt} many className={`${t.tall} ${t.mono}`} placeholder="Empty, so everyone may read everything." max={600_000} />
        <div className={t.row}><CopyButton text={txt} label="Copy the file" disabled={!txt.trim()} /></div>
        {problems.length > 0 && <ul className={t.found}>{problems.slice(0, 12).map((p) => <li key={`${p.line}${p.text}`} data-level="improve"><Icon name="minus" /><span>{p.line > 0 && <b>Line {p.line}: </b>}{p.text}</span></li>)}</ul>}
      </div>
      <div>
        <Field label="The page to test" value={path} onChange={setPath} placeholder="/blog/my-post" hint="A path, or the whole address." max={2000} />
        <ul className={t.lines} aria-live="polite">{askRobots(txt, path).map((c) => <li key={c.id}><span className={c.allowed ? t.ok : t.no}><Icon name={c.allowed ? "check" : "close"} /></span><span><b>{c.name}</b><small>{c.what}</small><code>{c.rule ? `${c.id}, by “${c.rule}”` : c.id}</code></span><span className={`${t.num} ${c.allowed ? t.ok : t.no}`}>{c.allowed ? "May read" : "Blocked"}</span></li>)}</ul>
      </div>
    </Tool>
  );
}

export function SchemaGenerator() {
  const [id, setId] = useState(SCHEMAS[0].id), [all, setAll] = useState<Record<string, string>>({}), kind = SCHEMAS.find((k) => k.id === id)!;
  const has = kind.fields.some((f) => all[f.id]?.trim()), missing = kind.fields.filter((f) => f.must && !all[f.id]?.trim());
  return (
    <Tool>
      <div>
        <div className={t.row} role="group" aria-label="What the page is about">{SCHEMAS.map((k) => <Pick key={k.id} on={k.id === id} onClick={() => setId(k.id)}>{k.name}</Pick>)}</div>
        <p className={t.hint}>{kind.what}</p>
        {kind.fields.map((f) => <Field key={f.id} label={f.label} value={all[f.id] ?? ""} onChange={(v) => setAll((o) => ({ ...o, [f.id]: v }))} placeholder={f.hint} many={f.many} max={5000} />)}
      </div>
      <div>
        <Out title="JSON-LD" text={has ? schemaCode(kind, Object.fromEntries(kind.fields.map((f) => [f.id, all[f.id] ?? ""]))) : ""} empty="Fill in a field and the code appears here." label="Copy the code" />
        {has && missing.length > 0 && <p className={t.hint}>Google also wants: {missing.map((f) => f.label.split(",")[0].toLowerCase()).join(" and ")}.</p>}
        <p className={t.hint}>When it’s on your page, test it with <a className={s.u} href="https://search.google.com/test/rich-results">Google’s Rich Results Test</a> or the <a className={s.u} href="https://validator.schema.org/">Schema Markup Validator</a>.</p>
      </div>
    </Tool>
  );
}

const BLANK: LlmsLink = { name: "", url: "", note: "" };
export function LlmsGenerator() {
  const [mode, setMode] = useState<"write" | "check">("write"), site = useRead<{ name: string; summary: string; links: LlmsLink[] }>("site"), file = useRead<{ url: string; text: string | null }>("llms");
  const [x, setX] = useState({ name: "", summary: "", details: "" }), [links, setLinks] = useState<LlmsLink[]>([BLANK]), [has, setHas] = useState(""), [note, setNote] = useState("");
  const fill = async (url: string) => { const r = await site.read(url); if (r) { setX((o) => ({ ...o, name: r.name, summary: r.summary })); setLinks(r.links.length ? r.links : [BLANK]); } };
  const open = async (url: string) => { const r = await file.read(url); if (r) { setHas(r.text ?? ""); setNote(r.text === null ? `There is no file at ${r.url}.` : `Opened ${r.url}.`); } };
  const link = (i: number, k: keyof LlmsLink) => (v: string) => setLinks((l) => l.map((o, n) => (n === i ? { ...o, [k]: v } : o)));
  const any = Boolean(x.name || x.summary || links.some((l) => l.url));
  return (
    <Tool>
      <div className={t.wide}>
        <div className={t.row}><Pick on={mode === "write"} onClick={() => setMode("write")}>Write one</Pick><Pick on={mode === "check"} onClick={() => setMode("check")}>Check one</Pick></div>
        {mode === "write" ? <Ask key="write" label="Your website" go="Fill it in from my site" busy={site.busy} error={site.error} onGo={fill} hint="It reads your home page. You can also fill in the fields yourself." /> : <Ask key="check" label="Your website" go="Open llms.txt" busy={file.busy} error={file.error} onGo={open} hint="Or paste the file below." />}
      </div>
      {mode === "write" ? <>
        <div>
          <Field label="Name of the site" value={x.name} onChange={(v) => setX((o) => ({ ...o, name: v }))} placeholder="Example" max={200} />
          <Field label="What it is, in a sentence or two" value={x.summary} onChange={(v) => setX((o) => ({ ...o, summary: v }))} many placeholder="Example is a planner for small teams. It runs in the browser." max={1000} />
          <Field label="Anything a reader should know" value={x.details} onChange={(v) => setX((o) => ({ ...o, details: v }))} many placeholder="Who it is for, what it costs, what it doesn’t do." max={5000} />
          <div className={t.pages} role="group" aria-label="Pages">{links.map((l, i) => <div key={i}>
            <input aria-label={`Page ${i + 1}: name`} value={l.name} placeholder="Pricing" maxLength={200} onChange={(e) => link(i, "name")(e.target.value)} /><input aria-label={`Page ${i + 1}: address`} value={l.url} placeholder="https://example.com/pricing" maxLength={2000} onChange={(e) => link(i, "url")(e.target.value)} />
            <input aria-label={`Page ${i + 1}: what is on it`} value={l.note} placeholder="What is on it, in a few words" maxLength={300} onChange={(e) => link(i, "note")(e.target.value)} />
            <button type="button" className={t.icon} aria-label={`Remove page ${i + 1}`} onClick={() => setLinks((o) => (o.length > 1 ? o.filter((_, n) => n !== i) : [BLANK]))}><Icon name="close" size={16} /></button></div>)}
          </div>
          <div className={t.row}><button type="button" className={s.b} onClick={() => setLinks((l) => [...l, BLANK])}>Add a page</button></div>
        </div>
        <div><Out title="llms.txt" text={any ? llmsText({ ...x, links }) : ""} empty="Type your website’s address or fill in the fields, and the file appears here." label="Copy the file" /></div>
      </> : <>
        <div><Field label="llms.txt" value={has} onChange={(v) => { setHas(v); setNote(""); }} many className={`${t.tall} ${t.mono}`} placeholder={"# Example\n\n> What the site is, in a sentence.\n\n## Pages\n\n- [Pricing](https://example.com/pricing): What it costs"} max={600_000} />{note && <p className={t.hint}>{note}</p>}</div>
        <div><div className={t.head}><h2>What we found</h2></div>{has.trim() ? <Findings list={checkLlms(has)} /> : <p className={t.hint}>{note || "Open your file or paste it, and the check appears here."}</p>}</div>
      </>}
    </Tool>
  );
}
