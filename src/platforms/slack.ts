import { randomUUID } from "node:crypto";
import { AppError, PlatformError } from "@/core/errors";
import { YEARS } from "./blog";
import { call } from "./http";
import { countChars } from "./text";
import type { Platform } from "./types";

// https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks
const NAME = "Slack";
const escape = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const GONE = /no_service|no_team|channel_not_found|channel_is_archived|invalid_token|no_active_hooks|action_prohibited/;

const post = (url: string, json: object, commit = false) =>
  call(url, { platform: NAME, json, commit }).catch((e) => {
    if (e instanceof PlatformError && GONE.test(e.message)) throw new PlatformError("auth", "This Slack webhook no longer works. Connect a new one.");
    throw e;
  });

export const slack: Platform = {
  id: "slack",
  name: NAME,
  group: "community",
  maxText: 3000, // the most one block of text can hold
  measure: (t) => countChars(escape(t)),
  formats: [{ id: "post", name: "Message", body: "single", media: { min: 0, max: 10, kinds: ["image"] } }],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/gif"], videoMimes: [], maxImageBytes: 30_000_000, maxVideoBytes: 0 },
  needsPublicMedia: true,
  advice: [
    { text: "People read it between other work. The first sentence has to be enough." },
    { text: "Ask for replies in a thread, so the channel stays readable." },
  ],
  brief: `A message in a Slack channel, among people who know the product or the team. Hard limit 3,000 characters, best under 100 words.
Say what happened and what it means for them in the first sentence. *Single asterisks* make bold, and Markdown headings, tables and [links](…) don't work: write addresses out in full. No hashtags, and never @channel or @here.`,
  metrics: [],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "name", label: "Channel name", placeholder: "#announcements", help: "So you can tell it apart from other channels." },
      { key: "url", label: "Webhook URL", secret: true, placeholder: "https://hooks.slack.com/services/…", help: "Create a Slack app, turn on Incoming Webhooks and add one to your channel. WePosted posts one short test message there now.", link: { label: "Create a Slack app", url: "https://api.slack.com/apps?new_app=1" } },
    ],
    async connect({ name, url }) {
      const ids = url.match(/^https:\/\/hooks\.slack\.com\/services\/(T\w+)\/(B\w+)\/\w+$/);
      if (!ids) throw new AppError("invalid", "That isn't a Slack webhook URL. It starts with https://hooks.slack.com/services/.");
      await post(url, { text: "WePosted can now post to this channel." }).catch((e) => {
        if (e instanceof PlatformError && (e.kind === "auth" || e.kind === "invalid")) throw new AppError("invalid", "Slack didn't accept this webhook. Copy the URL again, or make a new one.");
        throw e;
      });
      return { profile: { externalId: `${ids[1]}/${ids[2]}`, handle: name.slice(0, 80), name: "Slack channel" }, secret: url };
    },
  },
  async publish(c) {
    // Slack gives webhooks no message ID back, so WePosted keeps one of its own.
    const externalId = await c.step("id", async () => randomUUID());
    const text = escape(c.content.text);
    await c.commit("post", async () => {
      await post(c.token, {
        text,
        ...(c.media.length ? {
          blocks: [...(text ? [{ type: "section", text: { type: "mrkdwn", text } }] : []), ...c.media.map((m) => ({ type: "image", image_url: m.publicUrl({ hours: YEARS }), alt_text: m.alt.slice(0, 2000) || "Picture" }))],
        } : {}),
      }, true);
      return true;
    });
    return { externalId };
  },
};
