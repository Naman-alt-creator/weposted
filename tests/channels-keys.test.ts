// Channels connected with a key or an address, against a pretend internet: what is asked for, what is sent, what is said when it fails.
import { finalizeEvent, generateSecretKey, getPublicKey, verifyEvent, type Event } from "nostr-tools/pure";
import { matchFilters, type Filter } from "nostr-tools/filter";
import * as nip44 from "nostr-tools/nip44";
import { useWebSocketImplementation } from "nostr-tools/pool";
import { afterEach, describe, expect, it, vi } from "vitest";
import { platform } from "@/platforms";
import { toHtml } from "@/platforms/blog";
import { connectFields, image, internet, publish, session } from "./channel-kit";

vi.mock("@/core/safe-fetch", async (original) => ({ ...(await original<object>()), publicRequest: vi.fn(), safeFetch: vi.fn(), assertPublicHost: vi.fn(async () => {}) }));
let net: ReturnType<typeof internet> | undefined;
afterEach(() => { net?.restore(); net = undefined; });
const TEXT = "First paragraph with **bold**.\n\nSee https://weposted.test/new.\n\n#OpenSource #dev";

describe("articles", () => {
  it("turns Markdown into HTML without letting anyone's HTML or scripts through", () => {
    const html = toHtml('## Why\n\nA [link](https://a.test) and <script>alert(1)</script>.\n\n[bad](javascript:alert(1)) <img src=x onerror=alert(1)>');
    expect(html).toContain("<h2>Why</h2>");
    expect(html).toContain('<a href="https://a.test">link</a>');
    expect(html).not.toMatch(/<script|<img|href="javascript/);
  });

  it("Dev.to: the closing hashtags become tags and the first picture becomes the cover", async () => {
    net = internet({ "GET /users/me": { json: { id: 5, username: "mia", name: "Mia" } }, "POST /api/articles": { json: { id: 91, url: "https://dev.to/mia/a" } }, "GET /analytics/totals": { json: { page_views: { total: 40 }, reactions: { total: 3 }, comments: { total: 1 } } } });
    expect(await connectFields("devto", { key: "k" })).toMatchObject({ profile: { externalId: "5", handle: "mia" }, secret: "k" });
    const [a, b] = [await image("Cover"), await image("Second")];
    expect(await publish("devto", { text: TEXT, media: [a, b] })).toMatchObject({ externalId: "91", url: "https://dev.to/mia/a" });
    const { article } = net.json("/api/articles");
    expect(article).toMatchObject({ title: "A title", published: true, tags: "opensource, dev", main_image: a.publicUrl() });
    expect(article.body_markdown).toContain(`![Second](${b.publicUrl()})`);
    expect(article.body_markdown).not.toContain("#OpenSource");
    expect(await platform("devto").fetchMetrics!(session(), "91")).toEqual({ impressions: 40, likes: 3, comments: 1 });
  });

  it("Hashnode: finds the blog, asks which one if there are several, and publishes there", async () => {
    const blogs = [{ id: "b1", title: "One", url: "https://one.hashnode.dev" }, { id: "b2", title: "Two", url: "https://two.hashnode.dev" }];
    net = internet({ "POST hashnode": (r) => ({ json: r.body.includes("publishPost") ? { data: { publishPost: { post: { id: "p1", url: "https://two.hashnode.dev/a" } } } } : { data: { me: { publications: { edges: blogs.map((node) => ({ node })) } } } } }) });
    await expect(connectFields("hashnode", { token: "t" })).rejects.toThrow("one.hashnode.dev, two.hashnode.dev");
    expect((await connectFields("hashnode", { token: "t", blog: "https://two.hashnode.dev/" })).profile).toMatchObject({ externalId: "b2", name: "Two" });
    expect((await publish("hashnode", { externalId: "b2", text: TEXT })).externalId).toBe("p1");
    expect(net.json("hashnode").variables.input).toMatchObject({ publicationId: "b2", tags: [{ slug: "opensource", name: "OpenSource" }, { slug: "dev", name: "dev" }] });
  });
  it("Hashnode: explains a refusal that arrives inside a successful answer", async () => {
    net = internet({ "POST hashnode": { json: { data: null, errors: [{ message: "Pro plan needed", extensions: { code: "FORBIDDEN" } }] } } });
    await expect(publish("hashnode", {})).rejects.toMatchObject({ kind: "invalid", message: "Hashnode: Pro plan needed" });
  });

  it("Ghost: signs each request with the key, and never sends the key itself", async () => {
    const key = `${"a".repeat(24)}:${"b".repeat(64)}`;
    net = internet({
      "GET /site/": { json: { site: { title: "Mia writes", url: "https://mia.test" } } }, "GET /posts/": { json: { posts: [] } },
      "POST /images/upload/": { json: { images: [{ url: "https://mia.test/cover.png" }] } }, "POST /posts/": { json: { posts: [{ id: "g1", url: "https://mia.test/a" }] } },
    });
    const { profile } = await connectFields("ghost", { site: "mia.ghost.io", key });
    expect(profile).toMatchObject({ handle: "mia.test", meta: { site: "https://mia.ghost.io" } });
    expect(await publish("ghost", { text: TEXT, token: key, meta: profile.meta, media: [await image("Cover")] })).toMatchObject({ externalId: "g1", url: "https://mia.test/a" });
    const [post] = net.json("/posts/").posts;
    expect(post).toMatchObject({ status: "published", feature_image: "https://mia.test/cover.png", tags: ["OpenSource", "dev"] });
    expect(post.html).toContain("<strong>bold</strong>");
    expect(JSON.stringify(net.sent.map((s) => [s.url, s.body, [...s.headers]]))).not.toContain("b".repeat(64));
    await expect(connectFields("ghost", { site: "mia.ghost.io", key: "short" })).rejects.toThrow("Admin API key");
  });

  it("WordPress: finds the site's API, and refuses to send a password without https", async () => {
    const page = (root: string) => ({ json: `<html><link rel='https://api.w.org/' href='${root}' /></html>` });
    net = internet({
      "GET /wp-json/wp/v2/users/me": { json: { id: 3, name: "Mia", capabilities: { publish_posts: true } } }, "GET /wp/v2/tags": { json: [{ id: 8, name: "opensource" }] }, "POST /wp/v2/tags": { json: { id: 9 } },
      "POST /wp/v2/media/": { json: {} }, "POST /wp/v2/media": { json: { id: 12, source_url: "https://blog.test/c.png" } }, "POST /wp/v2/posts": { json: { id: 44, link: "https://blog.test/a" } }, "GET unsafe.test": page("http://unsafe.test/wp-json/"), "GET blog.test": page("https://blog.test/wp-json/"),
    });
    const { profile, secret } = await connectFields("wordpress", { site: "https://blog.test", user: "mia", password: "app pass" });
    expect(profile).toMatchObject({ externalId: "3@blog.test", meta: { root: "https://blog.test/wp-json/" } });
    expect(await publish("wordpress", { text: TEXT, token: secret, meta: profile.meta, media: [await image("Cover")], settings: { category: "5" } })).toMatchObject({ externalId: "44" });
    expect(net.json("/wp/v2/posts")).toMatchObject({ status: "publish", featured_media: 12, tags: [8, 9], categories: [5] });
    await expect(connectFields("wordpress", { site: "http://unsafe.test", user: "mia", password: "x" })).rejects.toThrow("doesn't use https");
    expect(net.to("unsafe.test")).toHaveLength(1);
  });

  it("Beehiiv: goes on the web only, unless the person chose email for this post", async () => {
    net = internet({ "GET /publications?": { json: { data: [{ id: "pub_1", name: "Mia's letter" }] } }, "GET /posts/post_1": { json: { data: { web_url: "https://mia.beehiiv.com/p/a" } } }, "POST /publications/pub_1/posts": { json: { data: { id: "post_1" } } } });
    const { profile } = await connectFields("beehiiv", { key: "k" });
    expect(profile.externalId).toBe("pub_1");
    expect(await publish("beehiiv", { externalId: "pub_1", text: TEXT })).toMatchObject({ externalId: "post_1", url: "https://mia.beehiiv.com/p/a" });
    expect(net.json("/posts").recipients).toEqual({ web: { tier_ids: ["all"] } });
    await publish("beehiiv", { externalId: "pub_1", text: TEXT, settings: { send: "web_and_email" } });
    expect(net.json("/posts").recipients).toEqual({ web: { tier_ids: ["all"] }, email: { tier_ids: ["all"] } });
    expect(platform("beehiiv").askEachTime).toContain("send");
  });
});

describe("communities", () => {
  it("Lemmy: signs in once, keeps no password, and links the first address", async () => {
    net = internet({
      "POST /user/login": (r) => (JSON.parse(r.body).password === "right" ? { json: { jwt: "jwt" } } : { status: 400, json: { error: "incorrect_login" } }),
      "GET /api/v3/site": { json: { my_user: { local_user_view: { person: { id: 1, name: "mia" } } } } }, "POST /api/v3/post": { json: { post_view: { post: { id: 6, ap_id: "https://lemmy.test/post/6" }, counts: { comments: 0, upvotes: 1 } } } },
    });
    const made = await connectFields("lemmy", { server: "lemmy.test", user: "mia", password: "right" });
    expect(made).toMatchObject({ secret: "jwt", profile: { externalId: "mia@lemmy.test" } });
    expect(JSON.stringify(made)).not.toContain("right");
    await expect(connectFields("lemmy", { server: "lemmy.test", user: "mia", password: "wrong" })).rejects.toThrow("didn't accept");
    expect(await publish("lemmy", { text: TEXT, meta: { server: "lemmy.test" }, settings: { community: "12" } })).toMatchObject({ externalId: "6" });
    expect(net.json("/api/v3/post")).toMatchObject({ name: "A title", community_id: 12, url: "https://weposted.test/new" });
  });

  it("Discord: takes only a real webhook address, and can't ping a server", async () => {
    const url = "https://discord.com/api/webhooks/123/abc-DEF";
    net = internet({ "GET /webhooks/123": { json: { id: "123", name: "News", channel_id: "c1", guild_id: "s1" } }, "POST /webhooks/123": { json: { id: "m9" } } });
    await expect(connectFields("discord", { url: "https://evil.test/api/webhooks/123/abc" })).rejects.toThrow("isn't a Discord webhook");
    const { profile, secret } = await connectFields("discord", { url });
    expect(await publish("discord", { text: "@everyone hi", token: secret, meta: profile.meta, media: [await image()] })).toMatchObject({ externalId: "m9", url: "https://discord.com/channels/s1/c1/m9" });
    const [sent] = net.to("?wait=true");
    expect(sent.body).toContain('"allowed_mentions":{"parse":[]}');
    expect(sent.body).toContain('"description":"A green square"');
  });

  describe("Telegram", () => {
    const token = `123456:${"A".repeat(35)}`;
    const chat = { id: -1001234, type: "channel", title: "Mia's news", username: "mianews" };
    const routes = (member: object) => ({
      "POST /getMe": { json: { result: { id: 9 } } }, "POST /getChatMember": { json: { result: member } }, "POST /getChat": { json: { result: chat } },
      "POST /sendPhoto": { json: { result: { message_id: 70 } } }, "POST /sendMessage": { json: { result: { message_id: 71 } } },
    });
    it("needs a bot that may post", async () => {
      net = internet(routes({ status: "administrator", can_post_messages: false }));
      await expect(connectFields("telegram", { token, chat: "https://t.me/mianews" })).rejects.toThrow("may not post");
      expect(net.json("/getChat").chat_id).toBe("@mianews");
    });
    it("puts short text under the picture, and long text after it", async () => {
      net = internet(routes({ status: "administrator", can_post_messages: true }));
      const { profile } = await connectFields("telegram", { token, chat: "mianews" });
      const o = { token, externalId: profile.externalId, meta: profile.meta, media: [await image()] };
      expect(await publish("telegram", { ...o, text: "Short" })).toMatchObject({ externalId: "70", url: "https://t.me/mianews/70" });
      expect(net.to("/sendMessage")).toHaveLength(0);
      expect(await publish("telegram", { ...o, text: "x".repeat(1500) })).toMatchObject({ externalId: "71" });
      expect(net.to("/sendPhoto").at(-1)!.body).not.toContain("caption");
    });
    it("never shows the bot's token when something fails", async () => {
      net = internet({ "POST /sendMessage": { status: 403, json: { description: "Forbidden: bot was kicked from the channel chat" } } });
      const e = await publish("telegram", { token }).catch((x) => x);
      expect(e.kind).toBe("auth");
      expect(e.message).not.toContain(token);
    });
  });

  it("Slack: escapes what Slack would treat as commands, and reads its plain-word errors", async () => {
    const url = "https://hooks.slack.com/services/T1/B1/xyz";
    net = internet({ "POST hooks.slack.com": { json: undefined } });
    expect((await connectFields("slack", { name: "#news", url })).profile).toMatchObject({ externalId: "T1/B1", handle: "#news" });
    await publish("slack", { token: url, text: "<!channel> a & b" });
    expect(net.json("hooks.slack.com").text).toBe("&lt;!channel&gt; a &amp; b");
    net.restore();
    net = internet({ "POST hooks.slack.com": { status: 404, json: { error: "no_service" } } });
    await expect(publish("slack", { token: url })).rejects.toMatchObject({ kind: "auth" });
  });

  it("GitHub: needs discussions switched on, and posts in the chosen category", async () => {
    let on = false;
    net = internet({ "POST api.github.com/graphql": (r) => ({ json: { data: r.body.includes("createDiscussion") ? { createDiscussion: { discussion: { id: "D1", url: "https://github.com/mia/app/discussions/1" } } } : { repository: { id: "R1", nameWithOwner: "mia/app", hasDiscussionsEnabled: on, owner: {} } } } }) });
    await expect(connectFields("github", { repo: "mia/app", token: "t" })).rejects.toThrow("Discussions are off");
    on = true;
    expect((await connectFields("github", { repo: "https://github.com/mia/app", token: "t" })).profile).toMatchObject({ externalId: "R1", handle: "mia/app" });
    expect(await publish("github", { externalId: "R1", settings: { category: "C1" } })).toMatchObject({ externalId: "D1" });
    expect(net.json("graphql").variables.input).toMatchObject({ repositoryId: "R1", categoryId: "C1", title: "A title" });
  });

  it("asks for the settings a post can't do without", () => {
    for (const id of ["lemmy", "github", "pinterest", "tiktok", "youtube"]) expect(platform(id).settings!.safeParse({}).success, id).toBe(false);
  });
});

describe("Nostr", () => {
  // A relay and a signer app in memory. The person's key is known only to the signer.
  const personKey = generateSecretKey(), signerKey = generateSecretKey();
  const person = getPublicKey(personKey), signer = getPublicKey(signerKey);
  let stored: Event[] = [], secrets: string[] = [], refuse = false;
  const open = new Set<Fake>();
  class Fake {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    readyState = 0; onopen?: () => void; onmessage?: (e: { data: string }) => void; onclose?: () => void; onerror?: () => void;
    subs = new Map<string, Filter[]>();
    constructor(public url: string) { open.add(this); setTimeout(() => { this.readyState = 1; this.onopen?.(); }); }
    tell(m: unknown[]) { setTimeout(() => this.onmessage?.({ data: JSON.stringify(m) })); }
    close() { this.readyState = 3; open.delete(this); setTimeout(() => this.onclose?.()); }
    send(raw: string) {
      const [kind, a, ...rest] = JSON.parse(raw);
      if (kind === "REQ") { this.subs.set(a, rest); for (const e of stored) if (matchFilters(rest, e)) this.tell(["EVENT", a, e]); this.tell(["EOSE", a]); }
      if (kind === "CLOSE") this.subs.delete(a);
      if (kind === "EVENT") {
        if (refuse && a.kind === 1) return this.tell(["OK", a.id, false, "blocked: not today"]);
        this.tell(["OK", a.id, true, ""]);
        accept(a);
      }
    }
  }
  function accept(e: Event) {
    if (e.kind === 1 && !stored.some((s) => s.id === e.id)) stored.push(e);
    for (const s of open) for (const [id, filters] of s.subs) if (matchFilters(filters, e)) s.tell(["EVENT", id, e]);
    if (e.kind !== 24133 || !e.tags.some((t) => t[1] === signer)) return;
    const shared = nip44.getConversationKey(signerKey, e.pubkey);
    const { id, method, params } = JSON.parse(nip44.decrypt(e.content, shared));
    if (method === "connect") secrets.push(params[1]);
    const result = method === "connect" ? "ack" : method === "get_public_key" ? person : method === "sign_event" ? JSON.stringify(finalizeEvent(JSON.parse(params[0]), personKey)) : "pong";
    accept(finalizeEvent({ kind: 24133, created_at: Math.floor(Date.now() / 1000), tags: [["p", e.pubkey]], content: nip44.encrypt(JSON.stringify({ id, result }), shared) }, signerKey));
  }
  useWebSocketImplementation(Fake);
  const link = `bunker://${signer}?relay=${encodeURIComponent("wss://relay.test")}&secret=once`;

  it("never takes a private key, and only takes secure relays", async () => {
    await expect(connectFields("nostr", { bunker: "nsec1abcdef" })).rejects.toThrow("Never give your private key");
    await expect(connectFields("nostr", { bunker: `bunker://${signer}?relay=ws://relay.test` })).rejects.toThrow("wss://");
    await expect(connectFields("nostr", { bunker: "mia@example.com" })).rejects.toThrow("isn't a signer link");
  });
  it("posts a thread signed by the person, with the picture and tags other apps understand", async () => {
    const { profile, secret } = await connectFields("nostr", { bunker: link, relays: "wss://relay.test" });
    expect(profile).toMatchObject({ externalId: person, meta: { relays: "wss://relay.test" } });
    expect(secrets).toEqual(["once"]);
    expect(secret).not.toContain("once");
    const o = { externalId: person, token: secret, meta: profile.meta };
    const made = await publish("nostr", { ...o, format: "thread", parts: ["First #OpenSource", "Second", "Third"], media: [await image()] });
    const [a, b, c] = stored;
    expect(stored).toHaveLength(3);
    expect(stored.every((e) => e.pubkey === person && verifyEvent(e))).toBe(true);
    expect(made).toMatchObject({ externalId: a.id });
    expect(made.url).toMatch(/^https:\/\/njump\.me\/nevent1/);
    expect(a.content).toMatch(/^First #OpenSource\n\nhttps:\/\/weposted\.example\.com\/api\/media\/m\d+\.png$/);
    expect(a.tags).toEqual(expect.arrayContaining([["t", "opensource"], expect.arrayContaining(["imeta", "m image/png", "alt A green square"])]));
    expect(b.tags).toContainEqual(["e", a.id, "wss://relay.test", "root"]);
    expect(c.tags).toContainEqual(["e", b.id, "wss://relay.test", "reply"]);
    const reply = finalizeEvent({ kind: 1, created_at: 1, content: "Nice", tags: [["e", a.id]] }, generateSecretKey());
    stored.push(reply);
    expect(await platform("nostr").fetchMetrics!({ ...o, handle: "mia" } as never, a.id)).toEqual({ likes: 0, comments: 1, shares: 0 }); // the thread itself isn't counted
    refuse = true;
    await expect(publish("nostr", o)).rejects.toMatchObject({ kind: "invalid", message: expect.stringContaining("not today") });
  });
});
