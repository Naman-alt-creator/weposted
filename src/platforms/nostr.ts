import { generateSecretKey, type Event, type EventTemplate } from "nostr-tools/pure";
import { neventEncode, npubEncode } from "nostr-tools/nip19";
import { BunkerSigner, type BunkerPointer } from "nostr-tools/nip46";
import { SimplePool } from "nostr-tools/pool";
import { AppError, PlatformError } from "@/core/errors";
import { assertPublicHost } from "@/core/safe-fetch";
import { YEARS } from "./blog";
import { countChars, hashtags, links } from "./text";
import type { Platform, Session } from "./types";

// https://github.com/nostr-protocol/nips: posts are signed messages (01) kept by many relays. A signer app (46) holds
// the person's key and signs for WePosted, so the key itself never comes here.
const RELAYS = ["wss://relay.damus.io", "wss://nos.lol", "wss://relay.primal.net"];
type Secret = { key: string; bunker: BunkerPointer };
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const bytes = (s: string) => new Uint8Array(Buffer.from(s, "hex"));

async function relayUrl(typed: string): Promise<string> {
  let url: URL;
  try { url = new URL(typed.includes("://") ? typed : `wss://${typed}`); } catch { throw new AppError("invalid", `"${typed}" isn't a relay address. One looks like wss://nos.lol.`); }
  if (url.protocol !== "wss:" && process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS !== "true") throw new AppError("invalid", "Relay addresses must start with wss://.");
  await assertPublicHost(url.hostname);
  return url.toString().replace(/\/$/, "");
}

async function parseBunker(typed: string): Promise<BunkerPointer> {
  let url: URL | null = null;
  try { url = new URL(typed); } catch { /* explained below */ }
  const pubkey = url?.host || url?.pathname.replace(/^\/\//, "") || "";
  const relays = url?.searchParams.getAll("relay") ?? [];
  if (/^nsec1/i.test(typed)) throw new AppError("invalid", "Never give your private key to an app. Paste the bunker:// link from your signer instead.");
  if (url?.protocol !== "bunker:" || !/^[0-9a-f]{64}$/i.test(pubkey) || !relays.length) throw new AppError("invalid", "That isn't a signer link. It starts with bunker:// and names at least one relay.");
  return { pubkey: pubkey.toLowerCase(), relays: await Promise.all(relays.slice(0, 5).map(relayUrl)), secret: url.searchParams.get("secret") };
}

async function withPool<T>(run: (pool: SimplePool) => Promise<T>): Promise<T> {
  if (typeof WebSocket === "undefined") throw new AppError("unavailable", "Nostr needs Node.js 22 or newer on this server.");
  const pool = new SimplePool();
  try { return await run(pool); } finally { pool.destroy(); }
}

const signerFor = (s: Secret, pool: SimplePool, timeout = 25_000) => BunkerSigner.fromBunker(bytes(s.key), s.bunker, { pool, timeout, skipSwitchRelays: true });
const relaysOf = (s: Pick<Session, "meta">) => Promise.all((s.meta.relays ? s.meta.relays.split(" ") : RELAYS).map(relayUrl));

/** The same signed post can be sent again safely: relays know it by its ID, so there is never a second copy. */
async function spread(pool: SimplePool, relays: string[], event: Event) {
  const answers = await Promise.allSettled(pool.publish(relays, event));
  if (answers.some((a) => a.status === "fulfilled" && !/^connection (failure|skipped)/.test(a.value))) return;
  const why = answers.flatMap((a) => (a.status === "rejected" ? [String((a.reason as Error)?.message ?? a.reason)] : []))[0];
  throw new PlatformError(why && !/timed? ?out/i.test(why) ? "invalid" : "temporary", why ? `No Nostr relay accepted the post: ${why.slice(0, 200)}` : "Could not reach any Nostr relay.");
}

export const nostr: Platform = {
  id: "nostr",
  name: "Nostr",
  maxText: 2000,
  measure: countChars,
  formats: [
    { id: "post", name: "Note", body: "single", media: { min: 0, max: 10, kinds: ["image", "video"] } },
    { id: "thread", name: "Thread", body: "thread", media: { min: 0, max: 10, kinds: ["image", "video"] } },
  ],
  mediaRules: { imageMimes: ["image/jpeg", "image/png", "image/webp", "image/gif"], videoMimes: ["video/mp4", "video/quicktime"], maxImageBytes: 20_000_000, maxVideoBytes: 200_000_000 },
  needsPublicMedia: true,
  advice: [
    { text: "There is no central feed: each app decides what to show. Write for the people who follow you." },
    { text: "Notes are copied between servers and can't reliably be deleted, so check the facts before one goes out." },
  ],
  brief: `A Nostr note, read by people who care about owning their identity, open protocols and privacy. Hard limit 2,000 characters, best under 80 words.
Plain text, direct and personal, no marketing tone. Say it like a short message to people who build things. 0-2 lowercase hashtags at the end, such as #opensource.
Format "post": put everything in text. Format "thread": 2-5 notes in parts, only when the idea needs it.`,
  metrics: ["likes", "comments", "shares"],
  tracksFollowers: false,
  publishing: "api",
  connect: {
    type: "fields",
    fields: [
      { key: "bunker", label: "Signer link", secret: true, placeholder: "bunker://…", help: "From a signer app such as Amber or nsec.app. Allow WePosted to sign notes there. Your private key stays in that app, so it must be online when a post goes out." },
      { key: "relays", label: "Relays", optional: true, placeholder: RELAYS.join(" "), help: "Where your notes are kept, separated by spaces. Leave empty for the usual ones." },
    ],
    async connect({ bunker, relays: typed }) {
      const pointer = await parseBunker(bunker);
      const relays = typed ? await Promise.all(typed.split(/[\s,]+/).filter(Boolean).slice(0, 10).map(relayUrl)) : [];
      const key = generateSecretKey();
      const secret: Secret = { key: hex(key), bunker: pointer };
      return withPool(async (pool) => {
        const pubkey = await (async () => {
          const signer = signerFor(secret, pool);
          await signer.connect({ name: "WePosted" }, ["sign_event:1"]);
          return signer.getPublicKey();
        })().catch(() => { throw new AppError("invalid", "Your signer didn't answer. Open it, make a new link and try again. Each link works once."); });
        const about = await pool.get(relays.length ? relays : RELAYS, { kinds: [0], authors: [pubkey] }, { maxWait: 4000 }).catch(() => null);
        let profile: { name?: unknown; display_name?: unknown; picture?: unknown } = {};
        try { profile = about ? JSON.parse(about.content) : {}; } catch { /* a broken profile is only a missing name */ }
        const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : undefined);
        const npub = npubEncode(pubkey);
        const picture = text(profile.picture) && /^https:\/\//.test(String(profile.picture)) ? String(profile.picture) : undefined;
        // The link's secret is used up now. Later requests are known by WePosted's own key.
        return {
          profile: { externalId: pubkey, handle: text(profile.name) ?? `${npub.slice(0, 12)}…`, name: text(profile.display_name) ?? text(profile.name) ?? "Nostr", avatar: picture, meta: relays.length ? { relays: relays.join(" ") } : undefined },
          secret: JSON.stringify({ ...secret, bunker: { ...pointer, secret: null } } satisfies Secret),
        };
      });
    },
  },
  async publish(c) {
    const relays = await relaysOf(c);
    const secret = JSON.parse(c.token) as Secret;
    const texts = c.format === "thread" ? c.content.parts : [c.content.text];
    const files = c.media.map((m) => ({ url: m.publicUrl({ hours: YEARS }), m }));
    const sent: Event[] = [];
    await withPool(async (pool) => {
      for (const [i, text] of texts.entries()) {
        const note = await c.step(`note:${i}`, async () => {
          const attached = i === 0 ? files : [];
          const template: EventTemplate = {
            kind: 1, created_at: Math.floor(Date.now() / 1000) + i, content: [text, ...attached.map((f) => f.url)].filter(Boolean).join("\n\n"),
            tags: [
              ...(i > 0 ? [["e", sent[0].id, relays[0], "root"], ...(i > 1 ? [["e", sent[i - 1].id, relays[0], "reply"]] : []), ["p", c.externalId]] : []),
              ...[...new Set(hashtags(text).map((t) => t.slice(1).toLowerCase()))].map((t) => ["t", t]),
              ...links(text).map((url) => ["r", url]),
              ...attached.map(({ url, m }) => ["imeta", `url ${url}`, `m ${m.mime}`, ...(m.width && m.height ? [`dim ${m.width}x${m.height}`] : []), ...(m.alt ? [`alt ${m.alt.replace(/\s+/g, " ")}`] : [])]),
            ],
          };
          return signerFor(secret, pool).signEvent(template).then((e) => ({ ...e }) as Event, (e) => {
            const why = String((e as Error)?.message ?? e);
            throw new PlatformError(/reject|denied|not allowed|unauthori[sz]ed/i.test(why) ? "auth" : "temporary", "Your Nostr signer didn't sign the post. Open the signer app, check that WePosted is allowed there, then try again.");
          });
        });
        if (note.pubkey !== c.externalId) throw new PlatformError("auth", "Your signer now uses a different Nostr account. Connect it again.");
        await c.step(`sent:${i}`, async () => { await spread(pool, relays, note); return true; });
        sent.push(note);
      }
    });
    return { externalId: sent[0].id, url: `https://njump.me/${neventEncode({ id: sent[0].id, relays: relays.slice(0, 2), author: c.externalId })}` };
  },
  async fetchMetrics(s, id) {
    const relays = await relaysOf(s);
    const events = await withPool((pool) => pool.querySync(relays, { kinds: [1, 6, 7], "#e": [id] }, { maxWait: 8000 }));
    const others = events.filter((e) => e.pubkey !== s.externalId);
    const count = (kind: number) => new Set(others.filter((e) => e.kind === kind && !(kind === 7 && e.content === "-")).map((e) => (kind === 1 ? e.id : e.pubkey))).size;
    return { likes: count(7), comments: count(1), shares: count(6) };
  },
};
