"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, messageOf } from "./api";
import { useAction, useToast } from "./feedback";
import { AgentTile, Glyph, Icon, Mark, type IconName } from "./icons";
import { Menu } from "./menu";
import type { AgentRow, Chat as FullChat, ChatMessage, ChatRow } from "./types";

const EVENT = "weposted:chat";
/** Open the chat from anywhere, to talk with one channel's agent. */
export const openChat = (platform: string | null = null) => window.dispatchEvent(new CustomEvent(EVENT, { detail: platform }));

/** Beside the page when there is room, otherwise a window over it. Keep in step with globals.css. */
const WIDE = "(min-width: 1400px)";
type State = "auto" | "open" | "closed";
const remember = (closed: boolean) => { document.cookie = `weposted_chat=${closed ? "closed" : ""}; path=/; samesite=lax; max-age=${closed ? 31536000 : 0}`; };

type Message = Pick<ChatMessage, "id" | "role" | "text" | "drafts" | "rules" | "files">;
/** What the server takes: plain text, and not a whole book. */
const TEXT = ".txt,.md,.markdown,.csv", MAX_TEXT = 12_000, MAX_FILES = 3;

export function Chat({ agents, offered, brand, closed }: { agents: AgentRow[]; /** The agent of every channel that can be connected. They answer before it is. */ offered: Pick<AgentRow, "platform" | "platformName" | "name">[]; brand: string; closed: boolean }) {
  // "auto" is open beside the page on a wide screen and a button on a small one, decided by the styles, so nothing jumps while loading.
  const [state, setState] = useState<State>(closed ? "closed" : "auto");
  const [chat, setChat] = useState<{ id: string; title: string } | null>(null);
  const [agent, setAgent] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [recent, setRecent] = useState<ChatRow[] | null>(null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<{ name: string; text: string }[]>([]);
  const [at, setAt] = useState(0); // the marked agent in the list that "@" opens
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const turn = useRef(0); // an answer that arrives after another chat was opened belongs to the old one
  const key = `weposted:chat:${brand}`;
  const keep = useCallback((id: string | null) => { try { if (id) sessionStorage.setItem(key, id); else sessionStorage.removeItem(key); } catch { /* blocked storage: the chat is still in the list */ } }, [key]);
  const everyone = [...offered, ...agents.filter((a) => !offered.some((o) => o.platform === a.platform))];
  const who = everyone.find((a) => a.platform === agent);
  const name = who?.name ?? "WePosted";

  const show = useCallback(() => { const wide = window.matchMedia(WIDE).matches; if (wide) remember(false); setState("open"); setTimeout(() => box.current?.focus(), 50); }, []);
  const hide = () => { if (window.matchMedia(WIDE).matches) remember(true); setState("closed"); };
  const fresh = useCallback((platform: string | null) => { turn.current++; setChat(null); setMessages([]); setAgent(platform); keep(null); box.current?.focus(); }, [keep]);
  const open = useCallback(async (id: string) => {
    const mine = ++turn.current;
    const c = await api<FullChat>("GET", `/chats/${id}`);
    if (mine !== turn.current) return;
    setChat(c); setAgent(c.platform); setMessages(c.messages); keep(c.id);
  }, [keep]);

  useEffect(() => {
    let last: string | null = null;
    try { last = sessionStorage.getItem(key); } catch { /* start with an empty chat */ }
    if (last) open(last).catch(() => keep(null)); // deleted meanwhile
  }, [key, open, keep]);
  useEffect(() => {
    const on = (e: Event) => { const p = (e as CustomEvent<string | null>).detail; fresh(p); show(); };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [fresh, show]);
  useEffect(() => { if (messages.length) end.current?.scrollIntoView({ block: "end" }); }, [messages]);

  const send = async (message: string) => {
    const said = message.trim();
    if (!said || busy) return;
    const mine = turn.current, sent = files;
    setText(""); setFiles([]);
    setMessages((m) => [...m, { id: "sending", role: "person", text: said, drafts: [], rules: [], files: sent.map((f) => f.name) }]);
    await run("send", async () => {
      try {
        const r = await api<FullChat>("POST", "/chats/messages", { message: said, ...(sent.length ? { files: sent } : {}), ...(chat ? { chatId: chat.id } : agent ? { platform: agent } : {}) });
        setRecent(null);
        if (mine !== turn.current) return;
        setChat(r); keep(r.id);
        setMessages((m) => [...m.filter((x) => x.id !== "sending"), ...r.messages]);
      } catch (e) {
        if (mine !== turn.current) return;
        // Nothing was saved, so the words go back where they were typed.
        setMessages((m) => m.filter((x) => x.id !== "sending"));
        setText((t) => t || said); setFiles((f) => (f.length ? f : sent));
        if (e instanceof ApiError && e.code === "not_found") fresh(agent);
        toast(messageOf(e), true);
      }
    });
  };
  const change = (id: string, patch: (m: Message) => Message) => setMessages((l) => l.map((m) => (m.id === id ? patch(m) : m)));
  const useDraft = (m: Message, n: number) => run(`${m.id}d${n}`, async () => {
    const { postId } = await api<{ postId: string }>("POST", `/chats/messages/${m.id}/accept`, { draft: n });
    change(m.id, (x) => ({ ...x, drafts: x.drafts.map((d, i) => (i === n ? { ...d, postId } : d)) }));
    router.push(`/compose/${postId}`);
  });
  const useRule = (m: Message, n: number) => run(`${m.id}r${n}`, async () => {
    await api("POST", `/chats/messages/${m.id}/accept`, { rule: n });
    change(m.id, (x) => ({ ...x, rules: x.rules.map((r, i) => (i === n ? { ...r, saved: true } : r)) }));
    router.refresh();
  });
  const starts: [IconName, string][] = who ? [["chart", `What works on ${who.platformName}?`], ["write", `Write a post for ${who.platformName}`]]
    : [["todo", "What needs me today?"], ["calendar", "What should I post next week?"], ["chart", "How did my last posts do?"], ["write", "Write a post about what I shipped"]];
  // A chat has one agent, so another one starts a new chat. What was typed stays.
  const talk = (p: string | null) => { if (p !== agent) { if (messages.length) fresh(p); else setAgent(p); } box.current?.focus(); };
  const choices = [{ id: null as string | null, name: "WePosted" }, ...everyone.map((a) => ({ id: a.platform as string | null, name: a.name }))];
  const typed = /(^|\s)@(\w*)$/.exec(text);
  const found = typed ? choices.filter((a) => a.name.toLowerCase().startsWith(typed[2].toLowerCase())) : [];
  const choose = (p: string | null) => { setText((t) => t.replace(/@\w*$/, "")); setAt(0); talk(p); };
  const add = (list: File[]) => run("file", async () => {
    const read = await Promise.all(list.slice(0, MAX_FILES).map(async (f) => ({ name: f.name.slice(0, 120), size: f.size, text: f.size > 1_000_000 ? "" : (await f.text()).trim() })));
    const long = read.find((f) => f.size > 1_000_000 || f.text.length > MAX_TEXT), empty = read.find((f) => !f.text || f.text.includes("\0"));
    if (long) toast(`${long.name} is too long. A file can have up to ${MAX_TEXT.toLocaleString("en")} characters.`, true);
    else if (empty) toast(`There is no text to read in ${empty.name}. Add a .txt, .md or .csv file.`, true);
    else setFiles((f) => [...f, ...read.map(({ name, text }) => ({ name, text }))].slice(-MAX_FILES));
    box.current?.focus();
  });

  return (
    <aside className="chat" data-state={state} aria-label="Chat">
      <button type="button" className="chat-open" aria-label="Open the chat" onClick={show}><Icon name="chat" size={20} /></button>
      <div className="chat-in">
        <header>
          <Menu className="btn ghost chat-title" label={<><span className="clip">{chat?.title ?? "New chat"}</span><Icon name="down" size={14} /></>} name={`${chat?.title ?? "New chat"}. Other chats`}>
            {(close) => <Recent rows={recent} current={chat?.id} onLoad={setRecent} onOpen={(id) => { close(); open(id).catch((e) => toast(messageOf(e), true)); }} />}
          </Menu>
          <button type="button" className="btn icon ghost small" aria-label="New chat" title="New chat" onClick={() => fresh(agent)}><Icon name="write" size={16} /></button>
          {chat && <Menu className="btn icon ghost small" align="end" name="More" label={<Icon name="more" size={16} />} disabled={!!busy}>
            <button type="button" className="opt err" onClick={() => run("delete", async () => { await api("DELETE", `/chats/${chat.id}`); setRecent(null); fresh(agent); toast("Chat deleted. Drafts you kept from it are still there."); })}>Delete this chat</button>
          </Menu>}
          <button type="button" className="btn icon ghost small" aria-label="Minimise the chat" title="Minimise" onClick={hide}><Icon name="minus" size={16} /></button>
        </header>
        <div className="chat-log" role="log" aria-live="polite">
          {!messages.length && (
            <div className="chat-hello">
              {who ? <Glyph id={who.platform} name={name} /> : <Mark />}
              <div><h2>{who ? `Your ${name}` : "What should we work on?"}</h2><p className="muted">{who ? `It knows ${who.platformName} and the rules you gave it.` : "WePosted knows your strategy, your posts and your results."} Nothing goes out unless you say so.</p></div>
              <ul>{starts.map(([icon, s]) => <li key={s}><button type="button" disabled={!!busy} onClick={() => (s.startsWith("Write") ? (setText(`${s}${who ? " about " : ": "}`), box.current?.focus()) : send(s))}><Icon name={icon} size={18} />{s}</button></li>)}</ul>
            </div>
          )}
          {messages.map((m) => m.role === "person" ? <div key={m.id} className="said"><p className="prose">{m.text}</p>{m.files.map((f, i) => <span key={i} className="meta"><Icon name="file" size={14} />{f}</span>)}</div> : (
            <div key={m.id} className="answer">
              {m.text && <p className="prose">{m.text}</p>}
              {m.drafts.map((d, n) => (
                <div key={n} className="card suggested">
                  <span className="actions meta">{d.platform && d.by ? <><Glyph id={d.platform} name={d.by} bare />{d.by}</> : "For every channel"}</span>
                  <p className="prose">{d.text}</p>
                  {d.notes.map((x, i) => <p key={i} className="meta warn">{x.message}</p>)}
                  <div><button type="button" className="btn small" disabled={!!busy} onClick={() => useDraft(m, n)}>{busy === `${m.id}d${n}` ? "Opening…" : d.postId ? "Open the draft" : "Use as a draft"}</button></div>
                </div>
              ))}
              {m.rules.map((r, n) => (
                <div key={n} className="card suggested">
                  <span className="actions meta"><Glyph id={r.platform} name={r.by} bare />A rule for the {r.by}</span>
                  <p>{r.rule}</p>
                  <div>{r.saved ? <span className="meta ok">Saved with the {r.by}</span> : <button type="button" className="btn small" disabled={!!busy} onClick={() => useRule(m, n)}>{busy === `${m.id}r${n}` ? "Saving…" : "Save this rule"}</button>}</div>
                </div>
              ))}
            </div>
          ))}
          {busy === "send" && <p className="muted" role="status">{name} is thinking…</p>}
          <div ref={end} />
        </div>
        <form className="chat-box" onSubmit={(e) => { e.preventDefault(); send(text); }} onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); add([...e.dataTransfer.files]); } }}>
          {found.length > 0 && <div className="pop above" id="chat-agents" role="listbox" aria-label="Agents">{found.map((a, i) => <button key={a.id ?? ""} id={`chat-agent-${i}`} type="button" role="option" tabIndex={-1} className="opt" aria-selected={i === Math.min(at, found.length - 1)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(a.id)}>{a.id ? <Glyph id={a.id} name={a.name} bare /> : <Mark />}{a.name}</button>)}</div>}
          {files.length > 0 && <ul className="chat-files">{files.map((f, i) => <li key={i}><Icon name="file" size={14} /><span className="clip">{f.name}</span><button type="button" className="btn icon ghost small" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, n) => n !== i))}><Icon name="close" size={14} /></button></li>)}</ul>}
          <textarea ref={box} aria-label={`Message to ${name}`} rows={2} maxLength={4000} value={text} placeholder={`Ask ${who ? `the ${name}` : name}, or type @ for an agent`} onChange={(e) => { setText(e.target.value); setAt(0); }}
            aria-controls={found.length ? "chat-agents" : undefined} aria-activedescendant={found.length ? `chat-agent-${Math.min(at, found.length - 1)}` : undefined}
            onKeyDown={(e) => {
              if (found.length && ["ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); setAt((n) => (Math.min(n, found.length - 1) + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length); return; }
              if (found.length && ["Enter", "Tab"].includes(e.key) && !e.nativeEvent.isComposing) { e.preventDefault(); choose(found[Math.min(at, found.length - 1)].id); return; }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(text); }
            }} />
          <div className="between">
            <input ref={pick} type="file" hidden multiple accept={TEXT} onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
            <button type="button" className="btn icon ghost small" aria-label="Add a text file" title="Add a text file" disabled={!!busy} onClick={() => pick.current?.click()}><Icon name="clip" size={18} /></button>
            <Menu className="btn icon ghost small" above name="Connections" title="Connections" label={<Icon name="plug" size={18} />}>
              <p className="pad meta">Channels</p>
              {offered.map((p) => { const on = agents.some((a) => a.platform === p.platform && a.accounts.length); return <Link key={p.platform} className="opt" href={on ? `/agents/${p.platform}` : "/channels"}><Glyph id={p.platform} name={p.platformName} bare /><span className="grow">{p.platformName}</span><span className={`meta${on ? " ok" : ""}`}>{on ? "Connected" : "Not connected"}</span></Link>; })}
              <hr />
              <Link className="opt" href="/agents/seo"><AgentTile id="seo" size="s" />Google numbers</Link>
              <Link className="opt" href="/agents/code"><AgentTile id="code" size="s" />Your website&apos;s code</Link>
              <a className="opt" href="/mcp"><Icon name="chat" size={16} />Use WePosted in ChatGPT or Claude</a>
            </Menu>
            <Menu className="btn ghost small" above name={`Talking with ${name}. Change`} label={<>{who ? <Glyph id={who.platform} name={name} bare /> : <Mark />}<span className="clip">{name}</span><Icon name="down" size={14} /></>}>
              {choices.map((a) => <button key={a.id ?? ""} type="button" className="opt" aria-current={a.id === agent || undefined} onClick={() => talk(a.id)}>{a.id ? <Glyph id={a.id} name={a.name} bare /> : <Mark />}{a.name}</button>)}
            </Menu>
            <button className="btn primary icon small send" aria-label="Send" disabled={!!busy || !text.trim()}><Icon name="send" size={16} /></button>
          </div>
        </form>
      </div>
    </aside>
  );
}

function Recent({ rows, current, onLoad, onOpen }: { rows: ChatRow[] | null; current?: string; onLoad: (rows: ChatRow[]) => void; onOpen: (id: string) => void }) {
  const [failed, setFailed] = useState("");
  useEffect(() => { if (!rows) api<{ chats: ChatRow[] }>("GET", "/chats").then((r) => onLoad(r.chats), (e) => setFailed(messageOf(e))); }, [rows, onLoad]);
  if (!rows) return <p className="pad muted">{failed || "Loading…"}</p>;
  if (!rows.length) return <p className="pad muted">Your chats are kept here. Only you can see them.</p>;
  return rows.map((r) => <button key={r.id} type="button" className="opt" aria-current={r.id === current || undefined} onClick={() => onOpen(r.id)}><span className="clip">{r.title}</span></button>);
}
