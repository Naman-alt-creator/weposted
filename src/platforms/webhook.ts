import { createHash, createHmac, randomUUID } from "node:crypto";
import { AppError, PlatformError } from "@/core/errors";
import { normalizeUrl } from "@/core/safe-fetch";
import { call } from "./http";
import { countChars } from "./text";
import type { Platform } from "./types";

const NAME = "Webhook";
type Target = { url: string; secret?: string };

/** The timestamp is part of what is signed, so a copied request can't be sent again later. See docs/WEBHOOK.md. */
export const sign = (secret: string, timestamp: string, body: string) => `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;

async function send(to: Target, event: "ping" | "post.published", id: string, data: object, commit = false) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ event, id, ...data });
  return (await call<{ url?: unknown }>(to.url, {
    platform: NAME, userHost: true, method: "POST", body, commit, timeoutMs: 30_000,
    headers: {
      "content-type": "application/json", "x-weposted-event": event, "x-weposted-delivery": id, "x-weposted-timestamp": timestamp,
      ...(to.secret ? { "x-weposted-signature": sign(to.secret, timestamp, body) } : {}),
    },
  })).data;
}

/** Sends the finished post to an address of the person's own: Zapier, Make, n8n or their own code. */
export const webhook: Platform = {
  id: "webhook",
  name: NAME,
  group: "other",
  maxText: 5000,
  measure: countChars,
  formats: [{ id: "post", name: "Post", body: "single", media: { min: 0, max: 10, kinds: ["image", "video", "document"] } }],
  mediaRules: {
    imageMimes: ["image/jpeg", "image/png", "image/webp", "image/gif"], videoMimes: ["video/mp4", "video/quicktime"],
    maxImageBytes: 100_000_000, maxVideoBytes: 1_000_000_000,
  },
  needsPublicMedia: true,
  advice: [
    { text: "Your automation decides where this goes, so it has to make sense anywhere." },
    { text: "Keep links as full addresses, because formatting may not survive." },
  ],
  brief: `A plain version for the person's own automation, which may send it anywhere. Hard limit 5,000 characters. Stay close to the original: same points, same order, tidied up. Plain text that reads well on its own, with no hashtags, no @mentions and nothing that belongs to one network.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "name", label: "Name", placeholder: "Discord, through Zapier", help: "So you can tell it apart from other webhooks." },
      { key: "url", label: "Webhook address", placeholder: "https://hooks.zapier.com/…", secret: true, help: "From Zapier, Make, n8n or your own code. WePosted sends it one test message now." },
      { key: "secret", label: "Signing secret", secret: true, optional: true, help: "Any long random text. Use the same one on the other side to check that a message came from WePosted." },
    ],
    async connect({ name, url: typed, secret }) {
      const url = normalizeUrl(typed);
      if (url.protocol !== "https:" && process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS !== "true") throw new AppError("invalid", "The webhook address must start with https://.");
      const to: Target = { url: url.toString(), ...(secret ? { secret } : {}) };
      await send(to, "ping", randomUUID(), { message: "WePosted is connected." }).catch((e) => {
        if (e instanceof PlatformError && e.kind !== "rate_limit") throw new AppError("invalid", `${url.host} didn't accept the test message. Check the address, and that the workflow is switched on.`);
        throw e;
      });
      // Anyone who knows the address can post to it, so it is kept like a password. Only a fingerprint is stored in the open.
      return { profile: { externalId: createHash("sha256").update(to.url).digest("hex").slice(0, 32), handle: name.slice(0, 80), name: url.host }, secret: JSON.stringify(to) };
    },
  },
  async publish(c) {
    // The same ID on every try, so the other side can ignore a repeat.
    const id = await c.step("delivery", async () => randomUUID());
    const url = await c.commit("post", async () => {
      const answer = await send(JSON.parse(c.token) as Target, "post.published", id, {
        title: c.content.title, text: c.content.text,
        media: c.media.map((m) => ({ url: m.publicUrl(), type: m.mime, alt: m.alt, name: m.name })),
      }, true);
      return typeof answer.url === "string" && /^https:\/\//.test(answer.url) ? answer.url : null;
    });
    return { externalId: id, ...(url ? { url } : {}) };
  },
};
