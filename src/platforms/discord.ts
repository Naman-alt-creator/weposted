import { AppError, PlatformError } from "@/core/errors";
import { baseUrl } from "@/core/media";
import { call, fileOf, published, refused } from "./http";
import { countChars } from "./text";
import type { Platform } from "./types";

// https://docs.discord.com/developers/resources/webhook
const NAME = "Discord";
type Hook = { id: string; name?: string | null; channel_id: string; guild_id?: string };
const headers = () => ({ "user-agent": `DiscordBot (${baseUrl()}, 0.2)` }); // Discord asks apps to name themselves this way
const hookUrl = (typed: string) => {
  const m = typed.match(/^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(\d+)\/([\w-]+)\/?(?:\?.*)?$/);
  return m && `https://discord.com/api/webhooks/${m[1]}/${m[2]}`;
};

export const discord: Platform = {
  id: "discord",
  name: NAME,
  group: "community",
  maxText: 2000,
  measure: countChars,
  formats: [{ id: "post", name: "Message", body: "single", media: { min: 0, max: 10, kinds: ["image", "video"] } }],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/webp", "image/gif"], videoMimes: ["video/mp4", "video/quicktime"], maxImageBytes: 30_000_000, maxVideoBytes: 20_000_000 },
  advice: [
    { text: "The server moves fast, so the message has to make sense to someone who sees only that one." },
    { text: "A question starts more talk than an announcement." },
  ],
  brief: `A message in the person's own Discord server, read by people who already know the product. Hard limit 2,000 characters, best under 120 words.
Skip the introduction and say what is new or what you want to know. Casual and direct. **Bold** and short lists work, headings and tables don't. No hashtags, and never @everyone or @here.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [{ key: "url", label: "Webhook URL", secret: true, placeholder: "https://discord.com/api/webhooks/…", help: "In Discord, open the channel's settings, then Integrations, Webhooks, New Webhook, Copy Webhook URL. Its name and picture there are what people see." }],
    async connect({ url }) {
      const at = hookUrl(url);
      if (!at) throw new AppError("invalid", "That isn't a Discord webhook URL. It starts with https://discord.com/api/webhooks/.");
      const { data } = await call<Hook>(at, { platform: NAME, headers: headers() }).catch(refused("Discord doesn't know this webhook. Copy the URL again, or make a new one."));
      return { profile: { externalId: data.id, handle: data.name || "Discord channel", name: "Discord channel", meta: { channel: data.channel_id, server: data.guild_id ?? "" } }, secret: at };
    },
  },
  async publish(c) {
    const body = new FormData();
    const files = await Promise.all(c.media.map((m) => fileOf(m, m.kind === "image" ? { maxBytes: 8_000_000 } : undefined)));
    files.forEach((f, i) => body.set(`files[${i}]`, f.blob, f.name));
    body.set("payload_json", JSON.stringify({
      content: c.content.text, allowed_mentions: { parse: [] }, // a post must never ping a whole server
      ...(files.length ? { attachments: files.map((f, i) => ({ id: i, filename: f.name, description: c.media[i].alt.slice(0, 1024) })) } : {}),
    }));
    return c.commit("post", async () => {
      const { data } = await call<{ id?: string }>(`${c.token}?wait=true`, { platform: NAME, headers: headers(), body, commit: true, timeoutMs: 120_000 }).catch((e) => {
        if (e instanceof PlatformError && /unknown webhook/i.test(e.message)) throw new PlatformError("auth", "This Discord webhook was deleted. Connect a new one.");
        throw e;
      });
      const id = published(NAME, data.id);
      return { externalId: id, ...(c.meta.server ? { url: `https://discord.com/channels/${c.meta.server}/${c.meta.channel}/${id}` } : {}) };
    });
  },
};
