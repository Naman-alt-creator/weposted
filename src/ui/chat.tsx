"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, messageOf } from "./api";
import { useAction, useToast } from "./feedback";
import { Glyph, Icon, Mark } from "./icons";
import { Menu } from "./menu";
import type { AgentRow, Chat as FullChat, ChatMessage, ChatRow } from "./types";

const EVENT = "weposted:chat";
/** Open the chat from anywhere, to talk with one channel's agent. */
export const openChat = (platform: string | null = null) => window.dispatchEvent(new CustomEvent(EVENT, { detail: platform }));

/** Beside the page when there is room, otherwise a window over it. Keep in step with globals.css. */
const WIDE = "(min-width: 1400px)";
type State = "auto" | "open" | "closed";
const remember = (closed: boolean) => { document.cookie = `weposted_chat=${closed ? "closed" : ""}; path=/; samesite=lax; max-age=${closed ? 31536000 : 0}`; };

type Message = Pick<ChatMessage, "id" | "role" | "text" | "drafts" | "rules">;

export function Chat({ agents, brand, closed }: { agents: AgentRow[]; brand: string; closed: boolean }) {
  // "auto" is open beside the page on a wide screen and a button on a small one, decided by the styles, so nothing jumps while loading.
  const [state, setState] = useState<State>(closed ? "closed" : "auto");
  const [chat, setChat] = useState<{ id: string; title: string } | null>(null);
  const [agent, setAgent] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [recent, setRecent] = useState<ChatRow[] | null>(null);
  const [text, setText] = useState("");
  const { busy, run } = useAction();
  const toast = useToast();
  const router = useRouter();
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const turn = useRef(0); // an answer that arrives after another chat was opened belongs to the old one
  const key = `weposted:chat:${brand}`;
  const keep = useCallback((id: string | null) => { try { if (id) sessionStorage.setItem(key, id); else sessionStorage.removeItem(key); } catch { /* blocked storage: the chat is still in the list */ } }, [key]);
  const who = agents.find((a) => a.platform === agent);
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
    const mine = turn.current;
    setText("");
    setMessages((m) => [...m, { id: "sending", role: "person", text: said, drafts: [], rules: [] }]);
    await run("send", async () => {
      try {
        const r = await api<FullChat>("POST", "/chats/messages", { message: said, ...(chat ? { chatId: chat.id } : agent ? { platform: agent } : {}) });
        setRecent(null);
        if (mine !== turn.current) return;
        setChat(r); keep(r.id);
        setMessages((m) => [...m.filter((x) => x.id !== "sending"), ...r.messages]);
      } catch (e) {
        if (mine !== turn.current) return;
        // Nothing was saved, so the words go back where they were typed.
        setMessages((m) => m.filter((x) => x.id !== "sending"));
        setText((t) => t || said);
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
  const starts = who ? [`What works on ${who.platformName}?`, `Write a post for ${who.platformName}`] : ["What needs me today?", "How did my last posts do?", "Write a post about what I shipped"];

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
              <p><b>{who ? `This is your ${name}.` : "Ask about your posts, your plan or your results."}</b><br /><span className="muted">{who ? `It knows ${who.platformName} and the rules you gave it.` : "It knows this brand's strategy and everything in WePosted."} Nothing is saved or published unless you do it.</span></p>
              <div className="chips">{starts.map((s) => <button key={s} type="button" className="chip" disabled={!!busy} onClick={() => (s.startsWith("Write") ? (setText(`${s}${who ? " about " : ": "}`), box.current?.focus()) : send(s))}>{s}</button>)}</div>
            </div>
          )}
          {messages.map((m) => m.role === "person" ? <p key={m.id} className="said prose">{m.text}</p> : (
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
        <form className="chat-box" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <textarea ref={box} aria-label={`Message to ${name}`} rows={1} maxLength={4000} value={text} placeholder={`Ask ${who ? `the ${name}` : name}`} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(text); } }} />
          <div className="between">
            <Menu className="btn ghost small" above name={`Talking with ${name}. Change`} label={<>{who ? <Glyph id={who.platform} name={name} bare /> : <Mark />}<span className="clip">{name}</span><Icon name="down" size={14} /></>}>
              {/* A chat has one agent, so another one starts a new chat. */}
              {[null, ...agents.map((a) => a.platform)].map((p) => { const a = agents.find((x) => x.platform === p); return <button key={p ?? ""} type="button" className="opt" aria-current={p === agent || undefined} onClick={() => { if (p !== agent) { if (messages.length) fresh(p); else setAgent(p); } box.current?.focus(); }}>{a ? <Glyph id={a.platform} name={a.name} bare /> : <Mark />}{a?.name ?? "WePosted"}</button>; })}
            </Menu>
            <button className="btn primary icon small" aria-label="Send" disabled={!!busy || !text.trim()}><Icon name="send" size={16} /></button>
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
