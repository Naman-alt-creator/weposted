import { AppError, PlatformError } from "@/core/errors";
import { call, fileOf, published } from "./http";
import type { Platform, PublishContext } from "./types";

// https://core.telegram.org/bots/api
const NAME = "Telegram";
const CAPTION = 1024;
type Message = { message_id: number };
type Chat = { id: number | string; type: string; title?: string; username?: string };

/** The bot's token is part of the address, so an address must never end up in a message or a log. */
async function api<T>(token: string, method: string, o: { json?: object; body?: FormData; commit?: boolean } = {}): Promise<T> {
  const { data } = await call<{ result: T }>(`https://api.telegram.org/bot${token}/${method}`, { platform: NAME, method: "POST", ...o, timeoutMs: o.body ? 180_000 : 30_000 }).catch((e) => {
    // 403: the bot was removed from the chat or lost its rights there.
    if (e instanceof PlatformError && e.kind === "invalid" && /kicked|not a member|blocked|need administrator rights|not enough rights/i.test(e.message)) {
      throw new PlatformError("auth", "The Telegram bot may no longer post in this chat. Add it again as an administrator, then reconnect.");
    }
    throw e;
  });
  return data.result;
}

async function send(c: PublishContext, caption: string): Promise<Message> {
  const files = await Promise.all(c.media.map((m) => fileOf(m, m.kind === "image" && m.mime !== "image/gif" ? { maxBytes: 9_500_000, jpeg: m.mime === "image/webp" } : undefined)));
  const body = new FormData();
  body.set("chat_id", c.externalId);
  if (files.length === 1) {
    const [m] = c.media;
    const type = m.kind === "document" ? "Document" : m.kind === "video" ? "Video" : m.mime === "image/gif" ? "Animation" : "Photo";
    body.set(type.toLowerCase(), files[0].blob, files[0].name);
    if (caption) body.set("caption", caption);
    return api<Message>(c.token, `send${type}`, { body, commit: true });
  }
  body.set("media", JSON.stringify(files.map((_, i) => ({ type: c.media[i].kind === "video" ? "video" : "photo", media: `attach://f${i}`, ...(i === 0 && caption ? { caption } : {}) }))));
  files.forEach((f, i) => body.set(`f${i}`, f.blob, f.name));
  return (await api<Message[]>(c.token, "sendMediaGroup", { body, commit: true }))[0];
}

export const telegram: Platform = {
  id: "telegram",
  name: NAME,
  group: "community",
  maxText: 4096,
  measure: (t) => t.length,
  formats: [
    { id: "post", name: "Message", body: "single", media: { min: 0, max: 10, kinds: ["image", "video"] } },
    { id: "document", name: "Document", body: "single", media: { min: 1, max: 1, kinds: ["document"] } },
  ],
  mediaRules: {
    imageMimes: ["image/jpeg", "image/png", "image/webp", "image/gif"], videoMimes: ["video/mp4"], maxImageBytes: 30_000_000, maxVideoBytes: 50_000_000, gifAlone: true,
  },
  advice: [
    { text: "Everyone who follows the channel gets a notification, so send only what is worth one." },
    { text: "The first line shows in that notification. Put the news there." },
  ],
  brief: `A message in the person's Telegram channel, read on a phone. Hard limit 4,096 characters, best under 150 words, or under 1,000 characters with a picture so it fits in the caption.
The first line says the news. Short paragraphs with blank lines between them, and the link on its own line at the end. Plain text only: Markdown is not converted. At most 2 hashtags, or none.`,
  metrics: [], // bots can't see views
  tracksFollowers: true,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "token", label: "Bot token", secret: true, help: "Message @BotFather, send /newbot and copy the token it gives you.", link: { label: "Open @BotFather", url: "https://t.me/BotFather" } },
      { key: "chat", label: "Channel or group", placeholder: "@yourchannel", help: "Add the bot there as an administrator who may post. For a private channel, use its ID, which starts with -100." },
    ],
    async connect({ token, chat }) {
      if (!/^\d+:[\w-]{30,}$/.test(token)) throw new AppError("invalid", "That isn't a bot token. It looks like 123456:ABC-DEF…");
      const bot = await api<{ id: number }>(token, "getMe").catch((e) => {
        // Telegram answers 404 to a token it has never seen.
        if (e instanceof PlatformError && (e.kind === "auth" || e.kind === "invalid")) throw new AppError("invalid", "Telegram didn't accept this bot token.");
        throw e;
      });
      const chat_id = /^-?\d+$/.test(chat) ? chat : `@${chat.replace(/^(https?:\/\/)?(t\.me\/)?@?/i, "").replace(/\/.*$/, "")}`;
      const missing = (e: unknown): never => {
        if (e instanceof PlatformError && (e.kind === "invalid" || e.kind === "auth")) throw new AppError("invalid", "The bot can't see that channel. Check the name, and add the bot there as an administrator.");
        throw e;
      };
      const found = await api<Chat>(token, "getChat", { json: { chat_id } }).catch(missing);
      const member = await api<{ status: string; can_post_messages?: boolean }>(token, "getChatMember", { json: { chat_id, user_id: bot.id } }).catch(missing);
      const may = member.status === "creator" || (member.status === "administrator" && (found.type !== "channel" || member.can_post_messages)) || (found.type !== "channel" && member.status === "member");
      if (!may) throw new AppError("invalid", "The bot is there but may not post. Make it an administrator with the right to post messages.");
      return { profile: { externalId: String(found.id), handle: found.username ? `@${found.username}` : (found.title ?? chat), name: found.title ?? chat, meta: { username: found.username ?? "" } }, secret: token };
    },
  },
  async publish(c) {
    const { text } = c.content;
    // A caption holds less than a message. When the text doesn't fit, it follows the files as its own message.
    const fits = text.length <= CAPTION;
    const files = c.media.length ? await c.commit("media", async () => (await send(c, fits ? text : "")).message_id) : null;
    const id = files !== null && (fits || !text)
      ? files
      : await c.commit("post", async () => (await api<Message>(c.token, "sendMessage", { json: { chat_id: c.externalId, text }, commit: true })).message_id);
    const where = c.meta.username || (c.externalId.startsWith("-100") ? `c/${c.externalId.slice(4)}` : "");
    return { externalId: published(NAME, id), ...(where ? { url: `https://t.me/${where}/${id}` } : {}) };
  },
  fetchFollowers: (s) => api<number>(s.token, "getChatMemberCount", { json: { chat_id: s.externalId } }),
};
