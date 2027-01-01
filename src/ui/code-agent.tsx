"use client";
// The page of the Coding agent: connect the site's code, pick what to fix, and read the pull request.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { EveryPick } from "./every";
import { ConfirmButton, CopyButton, useAction } from "./feedback";
import { date, plural } from "./format";
import { Head } from "./head";
import { AgentTile, Icon } from "./icons";
import type { Code, GithubResult, Releases } from "./types";

type Fix = Code["fixes"][number];
const STATE: Record<Fix["status"], [string, string]> = { working: ["Working on it", ""], open: ["Waiting for you", " warn"], merged: ["Merged", " ok"], closed: ["Closed", ""], left: ["No longer followed", ""] };

export function CodePage({ code: c, releases, back, timezone }: { code: Code; releases: Releases; back: GithubResult; timezone: string }) {
  const { busy, run } = useAction();
  const router = useRouter();
  const [picked, setPicked] = useState(() => new Set(c.tasks.filter((t) => t.picked).slice(0, c.most).map((t) => t.id)));
  const chosen = c.tasks.filter((t) => picked.has(t.id));
  const ready = c.connected && !c.expired && Boolean(c.repo);
  const open = c.fixes.find((f) => f.status === "open"), working = c.fixes.some((f) => f.status === "working");
  const [now, ...before] = c.fixes;
  // Whether it was merged is only known on GitHub.
  const looked = useRef(false);
  useEffect(() => { if (open && !looked.current) { looked.current = true; api("POST", "/code/refresh").then(() => router.refresh(), () => {}); } }, [open, router]);
  const toggle = (id: string) => { const next = new Set(picked); if (!next.delete(id)) next.add(id); setPicked(next); };
  const fix = () => run("fix", async () => { await api("POST", "/code/fix", { ids: chosen.map((t) => t.id) }); router.refresh(); });
  const check = () => run("check", async () => { await api("POST", "/seo/check", {}); router.refresh(); });
  return (
    <>
      <Head title={<span className="actions"><AgentTile id="code" />Coding agent</span>} meta={ready ? c.repo : "Fixes your site in a pull request"} />
      <div className="page mid">
        {back.github === "failed" && <p className="banner failed">{back.message ?? "GitHub didn't connect. Try again."}</p>}
        {back.github === "cancelled" && <p className="banner">Nothing was connected.</p>}
        {ready ? <Repo code={c} /> : <Connect code={c} again={back.github === "picked"} />}
        {now && <Pull fix={now} timezone={timezone}>{now.status === "merged" && <button type="button" className="btn" disabled={!!busy} onClick={check}>{busy === "check" ? "Reading your site…" : "Check the site again"}</button>}</Pull>}
        <section className="section">
          <div className="between"><div><h2>What it can fix</h2><p className="meta">{c.checkedAt ? `Found by your other agents. Your site was last read ${date(c.checkedAt, timezone)}.` : "It works from what the SEO and GEO agents find on your site."}</p></div>
            {c.tasks.length > 0 && <Brief ids={chosen.map((t) => t.id)} />}</div>
          {!c.checkedAt && !c.tasks.length ? <div className="empty"><b>Your site hasn&apos;t been read yet</b><p>The check takes about a minute, changes nothing and uses no AI drafts.</p>{c.site ? <button type="button" className="btn primary" disabled={!!busy} onClick={check}>{busy === "check" ? "Reading your site…" : "Check my site"}</button> : <Link className="btn primary" href="/agents/seo">Add your website</Link>}</div>
            : !c.tasks.length ? <p className="muted">{open ? "Everything it can fix is in the pull request above." : "Nothing left that a change in your code would fix."}</p>
            : <>
              <div className="cards tasks">{c.tasks.map((t) => <label key={t.id} className="card"><span className="check"><input type="checkbox" checked={picked.has(t.id)} disabled={!!busy} onChange={() => toggle(t.id)} /><h3>{t.title}</h3></span><p className="muted">{t.why}</p><p className="meta">{t.from}, {plural(t.pages, "page")}</p></label>)}</div>
              {ready && !open && !working && <div className="actions"><button type="button" className="btn primary" disabled={!!busy || !chosen.length || chosen.length > c.most || !c.assistant} onClick={fix}>{busy === "fix" ? "Reading your code… up to three minutes" : `Open a pull request with ${plural(chosen.length, "fix", "fixes")}`}</button>
                <span className="meta">{!c.assistant ? "This needs an AI key on the server." : chosen.length > c.most ? `Pick up to ${c.most}, so it stays quick to read.` : c.public ? "This repository is public, so everyone can see the pull request." : "Your site changes only when you merge it."}</span></div>}
              {ready && open && <p className="meta">Merge or close the open pull request first. Then it can start the next one.</p>}
            </>}
          {c.byHand.length > 0 && <p className="meta">Not in the code, so for you or your host: {c.byHand.map((t, i) => (i ? t.toLowerCase() : t)).join("; ")}. <Link className="link" href="/agents/seo">See how</Link></p>}
        </section>
        {ready && c.assistant && <EveryPick key={c.every} agent="code" every={c.every} label="Opens a pull request when there is something new" />}
        {c.connected && !c.expired && c.assistant && <Shipped key={`${releases.repo}${releases.on}`} releases={releases} timezone={timezone} />}
        {before.length > 0 && <section className="section"><h2>Earlier pull requests</h2><ul className="where pulls">{before.map((f) => <li key={f.id}><a href={f.url} target="_blank" rel="noreferrer">{f.title}</a><span className="meta">{STATE[f.status][0]}, {date(f.createdAt, timezone)}</span></li>)}</ul></section>}
      </div>
    </>
  );
}

function Brief({ ids }: { ids: string[] }) {
  const [text, setText] = useState("");
  const { busy, run } = useAction();
  useEffect(() => setText(""), [ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return text ? <CopyButton className="btn" text={text}>Copy the list</CopyButton> : <button type="button" className="btn" disabled={!!busy || !ids.length} onClick={() => run("brief", async () => setText((await api<{ text: string }>("POST", "/code/brief", { ids })).text))}>{busy ? "Writing it down…" : "Use my own coding tool"}</button>;
}

function Connect({ code: c, again }: { code: Code; /** They just picked repositories on GitHub. */ again: boolean }) {
  const [repo, setRepo] = useState(c.repo), [key, setKey] = useState(""), [byKey, setByKey] = useState(!c.app);
  const { busy, run } = useAction();
  const router = useRouter();
  const go = () => run("connect", async () => { const { url } = await api<{ url: string }>("POST", "/code/connect"); window.location.assign(url); await new Promise(() => {}); });
  const once = useRef(false);
  useEffect(() => { if (again && c.app && !once.current) { once.current = true; go(); } }); // GitHub is asked once more, now that there is something to see
  if (c.connected && !c.expired) return <section className="section"><div><h2>Which one is your website made from?</h2><p className="meta">It only ever opens pull requests in the one you pick.</p></div><Pick code={c} /></section>;
  return (
    <section className="section">
      <div><h2>{c.expired ? "GitHub no longer lets WePosted in" : "Connect your site's code"}</h2><p className="muted">{c.expired ? "Connect it again to go on." : "It reads your code on GitHub and proposes changes in a pull request. It can't merge anything, so your site changes only when you say so."}</p></div>
      {!byKey ? <div className="actions"><button type="button" className="btn primary" disabled={!!busy} onClick={go}><img src="/platforms/github.svg" width={16} height={16} alt="" />{busy ? "Opening GitHub…" : "Connect GitHub"}</button><button type="button" className="btn ghost" onClick={() => setByKey(true)}>Use a key instead</button></div> : (
        <form className="form narrow" onSubmit={(e) => { e.preventDefault(); run("key", async () => { await api("POST", "/code/key", { repo, key }); setKey(""); router.refresh(); }); }}>
          <div className="field"><label htmlFor="repo">Repository</label><input id="repo" required maxLength={300} autoCapitalize="off" spellCheck={false} placeholder="yourname/website" value={repo} onChange={(e) => setRepo(e.target.value)} /></div>
          <div className="field"><label htmlFor="key">Key</label><input id="key" type="password" required minLength={20} maxLength={500} autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} />
            <span className="help"><a className="link" href={c.keyPage} target="_blank" rel="noreferrer">Make one on GitHub</a>. The page is filled in already: under &ldquo;Repository access&rdquo; choose only this repository, then press Generate and copy the key here. It is stored encrypted.</span></div>
          <div className="actions"><button className="btn primary" disabled={!!busy || !repo.trim() || !key.trim()}>{busy ? "Asking GitHub…" : "Connect"}</button>{c.app && <button type="button" className="btn ghost" onClick={() => setByKey(false)}>Back</button>}</div>
        </form>)}
      <p className="meta">Site not on GitHub? Pick the fixes below and copy them for your own coding tool, or for whoever looks after your site.</p>
    </section>
  );
}

function Pick({ code: c }: { code: Code }) {
  const { busy, run } = useAction();
  const router = useRouter();
  return <div className="actions"><select aria-label="Repository" className="chip" disabled={!!busy} value={c.repo} onChange={(e) => { const repo = e.target.value; if (repo) run("choose", async () => { await api("PUT", "/code", { repo }); router.refresh(); }); }}>{!c.repo && <option value="">Pick one</option>}{c.repos.map((r) => <option key={r}>{r}</option>)}</select>{c.addRepo && <a className="link" href={c.addRepo}>Add another on GitHub</a>}</div>;
}

/** Releases that become posts. They may come from another repository than the website's. */
function Shipped({ releases: r, timezone }: { releases: Releases; timezone: string }) {
  const { busy, run } = useAction();
  const router = useRouter();
  const set = (body: { repo?: string; on?: boolean }) => run("releases", async () => { await api("PUT", "/releases", body); router.refresh(); });
  return (
    <section className="section">
      <div><h2>Posts from your releases</h2><p className="muted">When you publish a release on GitHub, a post about it is waiting in the Agents Feed within about an hour. Each one uses an AI draft, and nothing goes out until you approve it.</p></div>
      {!r.allowed ? <p className="meta">This comes with the Pro plan. <Link className="link" href="/settings/plan">See plans</Link></p> : <>
        <div className="actions">
          <select aria-label="Repository to watch for releases" className="chip" disabled={!!busy} value={r.repo} onChange={(e) => { if (e.target.value) set({ repo: e.target.value, on: true }); }}>{!r.repo && <option value="">Pick a repository</option>}{r.repos.map((x) => <option key={x}>{x}</option>)}</select>
          {r.repo && <label className="check"><input type="checkbox" checked={r.on} disabled={!!busy} onChange={(e) => set({ on: e.target.checked })} /><span>Write a post for each release</span></label>}
        </div>
        {r.on && <p className="meta">{r.said || "No new release since you switched this on."}{r.checkedAt && ` Last looked ${date(r.checkedAt, timezone)}.`}</p>}
      </>}
    </section>
  );
}

function Repo({ code: c }: { code: Code }) {
  const router = useRouter();
  return (
    <div className="between"><div className="actions"><img src="/platforms/github.svg" width={20} height={20} alt="GitHub" />{c.repos.length > 1 ? <Pick code={c} /> : <a className="link" href={`https://github.com/${c.repo}`} target="_blank" rel="noreferrer">{c.repo}</a>}<span className="meta">{c.branch}{c.public && ", public"}</span></div>
      <ConfirmButton className="btn small ghost" title="Disconnect GitHub?" body="WePosted deletes its access and stops following pull requests. The ones that are open stay on GitHub." confirm="Disconnect" action={async () => { await api("DELETE", "/code"); router.refresh(); }}>Disconnect</ConfirmButton></div>
  );
}

function Pull({ fix: f, timezone, children }: { fix: Fix; timezone: string; children?: React.ReactNode }) {
  const [name, tone] = STATE[f.status];
  if (f.status === "working") return <p className="banner">It&apos;s reading your code and writing the changes. This takes up to three minutes.</p>;
  return (
    <section className="section">
      <div className="between"><div><h2>{f.title}</h2><p className="meta">Pull request {f.number}, opened {date(f.createdAt, timezone)}</p></div><div className="actions"><span className={`tag plain${tone}`}>{name}</span>{children}<a className={f.status === "open" ? "btn primary" : "btn"} href={f.url} target="_blank" rel="noreferrer">{f.status === "open" ? "Review it on GitHub" : "See it on GitHub"}</a></div></div>
      <div className="diffs">{f.changes.map((c, i) => (
        <details key={i} className="diff" open={i === 0 && f.status === "open"}><summary><Icon name="file" size={16} /><span className="mono clip">{c.path}</span>{c.added && <span className="tag plain">New</span>}<Icon name="down" size={16} /><span className="meta two">{c.why}</span></summary>
          <Diff before={c.before} after={c.after} /></details>))}</div>
      {f.skipped.length > 0 && <div><h3>Left alone</h3><ul className="where wide">{f.skipped.map((s) => <li key={s.id}><span>{s.title}</span><span className="meta two">{s.why}</span></li>)}</ul></div>}
    </section>
  );
}

/** Lines that went, lines that came, and the ones around them. */
function Diff({ before, after }: { before: string; after: string }) {
  const a = before ? before.split("\n") : [], b = after.split("\n");
  let top = 0, end = 0;
  while (top < a.length && top < b.length && a[top] === b[top]) top++;
  while (end < a.length - top && end < b.length - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const lines: [string, string][] = [...a.slice(0, top).map((t): [string, string] => [" ", t]), ...a.slice(top, a.length - end).map((t): [string, string] => ["-", t]), ...b.slice(top, b.length - end).map((t): [string, string] => ["+", t]), ...a.slice(a.length - end).map((t): [string, string] => [" ", t])];
  return <pre className="terminal">{lines.map(([m, t], i) => <span key={i} data-is={m === "+" ? "new" : m === "-" ? "old" : undefined}>{m} {t}{"\n"}</span>)}</pre>;
}
