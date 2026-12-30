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

  it("Webflow: finds the blog collection and its fields, and asks to loosen what it can't fill in", async () => {
    const field = (slug: string, type: string, more = {}) => ({ slug, type, displayName: slug, ...more });
    let fields = [field("name", "PlainText", { isRequired: true }), field("slug", "PlainText", { isRequired: true }), field("post-body", "RichText"), field("post-summary", "PlainText"), field("main-image", "Image"), field("color", "Color", { isRequired: true })];
    net = internet({
      "GET /v2/sites/s1/collections": { json: { collections: [{ id: "c0", displayName: "Authors", slug: "author" }, { id: "c1", displayName: "Blog Posts", slug: "post" }] } }, "GET /v2/sites": { json: { sites: [{ id: "s1", displayName: "Mia", shortName: "mia", customDomains: [{ url: "mia.test" }] }] } },
      "GET /v2/collections/c1": () => ({ json: { id: "c1", displayName: "Blog Posts", fields } }), "POST /v2/collections/c1/items/live": { status: 202, json: { id: "i1" } },
    });
    await expect(connectFields("webflow", { token: "t" })).rejects.toThrow("needs a value for color");
    fields = fields.slice(0, 5);
    const { profile } = await connectFields("webflow", { token: "t" });
    expect(profile).toMatchObject({ externalId: "c1", handle: "mia.test, Blog Posts", meta: { body: "post-body", summary: "post-summary", image: "main-image" } });
    const cover = await image("Cover");
    expect(await publish("webflow", { externalId: "c1", text: TEXT, meta: profile.meta, media: [cover], settings: { slug: "my-post", description: "Short." } })).toMatchObject({ externalId: "i1" });
    const { fieldData } = net.json("/items/live");
    expect(fieldData).toMatchObject({ name: "A title", slug: "my-post", "post-summary": "Short.", "main-image": { url: cover.publicUrl(), alt: "Cover" } });
    expect(fieldData["post-body"]).toContain("<strong>bold</strong>");
    expect(fieldData["post-body"]).not.toContain("#OpenSource");
  });

  it("HubSpot: makes a draft nobody sees first, then puts it online once", async () => {
    net = internet({
      "GET /cms/blog-settings/": { json: { results: [{ id: "77", name: "Mia's blog", absoluteUrl: "https://mia.test/blog" }] } }, "GET /cms/v3/blogs/authors": { json: { results: [{ id: "a1", fullName: "Mia" }, { id: "a2", fullName: "Noa" }] } },
      "POST /cms/v3/blogs/posts": { json: { id: "p9" } }, "PATCH /cms/v3/blogs/posts/p9": { json: { id: "p9", url: "https://mia.test/blog/my-post" } },
    });
    await expect(connectFields("hubspot", { token: "t" })).rejects.toThrow("Say which author: Mia, Noa.");
    const { profile } = await connectFields("hubspot", { token: "t", author: "noa" });
    expect(profile).toMatchObject({ externalId: "77", handle: "mia.test/blog", meta: { author: "a2" } });
    expect(await publish("hubspot", { externalId: "77", text: TEXT, meta: profile.meta, settings: { slug: "my-post", description: "Short." } })).toMatchObject({ externalId: "p9", url: "https://mia.test/blog/my-post" });
    expect(net.json("/blogs/posts")).toMatchObject({ name: "A title", contentGroupId: "77", blogAuthorId: "a2", slug: "my-post", metaDescription: "Short.", useFeaturedImage: false });
    expect(net.json("/blogs/posts")).not.toHaveProperty("state");
    expect(net.json("/blogs/posts/p9", "PATCH")).toEqual({ state: "PUBLISHED" });
  });

  it("Wix: writes as the author of the last post, and says when there is none", async () => {
    const site = "1a2b3c4d-1234-1234-1234-1a2b3c4d5e6f", url = { base: "https://mia.test", path: "/post/my-post" };
    let posts: object[] = [];
    net = internet({
      "POST /blog/v3/posts/query": () => ({ json: { posts } }), "POST /convert/to-ricos": { json: { document: { nodes: [1] } } },
      "POST /blog/v3/draft-posts/d1/publish": { json: { postId: "w1" } }, "POST /blog/v3/draft-posts": { json: { draftPost: { id: "d1" } } },
    });
    await expect(connectFields("wix", { site: "mia.test", key: "k" })).rejects.toThrow("isn't a Wix site ID");
    await expect(connectFields("wix", { site, key: "k" })).rejects.toThrow("Publish one post in Wix by hand first");
    posts = [{ id: "w0", memberId: "m1", url }];
    const { profile } = await connectFields("wix", { site: `https://manage.wix.com/dashboard/${site}/home`, key: "k" });
    expect(profile).toMatchObject({ externalId: site, handle: "mia.test", meta: { author: "m1" } });
    expect(await publish("wix", { externalId: site, token: "k", text: TEXT, meta: profile.meta, settings: { description: "Short." } })).toMatchObject({ externalId: "w1", url: "https://mia.test/post/my-post" });
    expect(net.to("/draft-posts", "POST").map((r) => r.url.split("/").at(-1))).toEqual(["draft-posts", "publish"]);
    expect(JSON.parse(net.to("/draft-posts", "POST")[0].body)).toEqual({ draftPost: { title: "A title", memberId: "m1", richContent: { nodes: [1] }, excerpt: "Short." } });
    expect(net.to("/draft-posts")[0].headers.get("wix-site-id")).toBe(site);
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

describe("Farcaster, Whop and Listmonk", () => {
  it("Farcaster: wants an approved signer, and shows the pictures or the link under the cast", async () => {
    let status = "pending_approval";
    net = internet({
      "GET /signer/": () => ({ json: { signer_uuid: "s-1", status, fid: 5 } }), "GET /user/bulk/": { json: { users: [{ fid: 5, username: "mia", display_name: "Mia", follower_count: 30 }] } },
      "POST /cast/": { json: { success: true, cast: { hash: "0x71d5225f77e0164388b1d4c120825f3a2c1f131c" } } }, "GET /cast/": { json: { cast: { reactions: { likes_count: 3, recasts_count: 2 }, replies: { count: 1 } } } },
    });
    await expect(connectFields("farcaster", { key: "k", signer: "s-1" })).rejects.toThrow("isn't approved yet");
    status = "approved";
    const { profile, secret } = await connectFields("farcaster", { key: "k", signer: "s-1" });
    expect(profile).toMatchObject({ externalId: "5", handle: "mia" });
    expect(await publish("farcaster", { token: secret, text: "We made a thing. https://weposted.test/new." })).toMatchObject({ url: "https://farcaster.xyz/mia/0x71d5225f" });
    expect(net.json("/cast/")).toEqual({ signer_uuid: "s-1", text: "We made a thing. https://weposted.test/new.", embeds: [{ url: "https://weposted.test/new" }] });
    await publish("farcaster", { token: secret, text: "Look https://weposted.test", media: [await image(), await image()] });
    expect(net.json("/cast/").embeds).toHaveLength(2);
    const s = session({ token: secret, externalId: "5" });
    expect(await platform("farcaster").fetchMetrics!(s, "0x71")).toEqual({ likes: 3, shares: 2, comments: 1 });
    expect(await platform("farcaster").fetchFollowers!(s)).toBe(30);
    expect(platform("farcaster").measure("é🙂")).toBe(6);
  });

  it("Whop: asks which forum, uploads files without the key, and waits until they are ready", async () => {
    const forums = [{ id: "f1", experience: { id: "exp_1", name: "General" } }, { id: "f2", experience: { id: "exp_2", name: "Wins" } }];
    let looks = 0;
    net = internet({
      "GET /accounts/me": { json: { id: "biz_1", title: "Mia's school" } }, "GET /forums?": { json: { data: forums } },
      "POST /v1/files": { status: 201, json: { id: "file_1", upload_status: "pending", upload_url: "https://bucket.test/put", upload_headers: { "Content-Type": "image/png" } } }, "PUT bucket.test": {},
      "GET /files/file_1": () => ({ json: { id: "file_1", upload_status: ++looks > 1 ? "ready" : "processing" } }),
      "POST /forum_posts": { json: { id: "post_1" } }, "GET /forum_posts/post_1": { json: { view_count: 40, like_count: null, comment_count: 2 } },
    });
    await expect(connectFields("whop", { key: "k" })).rejects.toThrow("Enter one of: General, Wins.");
    const { profile, secret } = await connectFields("whop", { key: "k", forum: "wins" });
    expect(profile).toMatchObject({ externalId: "exp_2", handle: "Wins", name: "Mia's school" });
    expect(await publish("whop", { externalId: "exp_2", token: secret, text: "A win", media: [await image()] })).toMatchObject({ externalId: "post_1" });
    expect(net.json("/forum_posts")).toEqual({ experience_id: "exp_2", content: "A win", attachments: [{ id: "file_1" }] });
    expect(net.to("/v1/files", "POST")).toHaveLength(1);
    const [put] = net.to("bucket.test");
    expect([put.headers.get("content-type"), put.headers.get("authorization")]).toEqual(["image/png", null]);
    expect(await platform("whop").fetchMetrics!(session(), "post_1")).toEqual({ impressions: 40, likes: undefined, comments: 2 });
  });

  it("Listmonk: prepares a draft, sends it once to the chosen list, and never runs what someone wrote", async () => {
    net = internet({
      "GET /api/lists": { json: { data: { results: [{ id: 3, name: "Readers", subscriber_count: 120 }] } } }, "PUT /api/campaigns/8/status": { json: { data: { id: 8, status: "running" } } },
      "POST /api/campaigns": { json: { data: { id: 8 } } }, "GET /api/campaigns/8": { json: { data: { views: 50, clicks: 6 } } },
    });
    const { profile, secret } = await connectFields("listmonk", { site: "http://lists.mia.test/admin/campaigns", user: "weposted", token: "t0k" });
    expect(profile).toMatchObject({ handle: "lists.mia.test", meta: { site: "https://lists.mia.test" } });
    const s = session({ token: secret, meta: profile.meta });
    expect(await platform("listmonk").choices!.list(s)).toEqual([{ id: "3", name: "Readers (120 people)" }]);
    expect(platform("listmonk").askEachTime).toEqual(["list"]);
    const text = "Hi {{ .Subscriber.Email }}, **news**.\n\n#product";
    expect(await publish("listmonk", { title: "It's out", text, token: secret, meta: profile.meta, settings: { list: "3" } })).toMatchObject({ externalId: "8" });
    const sent = net.json("/api/campaigns");
    expect(sent).toMatchObject({ subject: "It's out", lists: [3], type: "regular", content_type: "html", tags: ["product"] });
    expect(sent.body).toContain("<strong>news</strong>");
    expect(sent.body).not.toMatch(/\{\{ \.Subscriber/);
    expect(net.to("/status")).toHaveLength(1);
    expect(net.to("lists.mia.test").every((r) => r.headers.get("authorization") === "token weposted:t0k")).toBe(true);
    expect(await platform("listmonk").fetchMetrics!(s, "8")).toEqual({ impressions: 50, clicks: 6 });
  });
});

it("Skool, VK and MeWe: understand the address someone pastes, and open the right page", async () => {
  for (const [id, field, typed, handle, opens] of [
    ["skool", "group", "https://www.skool.com/Mia-School/about?x=1", "skool.com/mia-school", "https://www.skool.com/mia-school"],
    ["vk", "page", "https://m.vk.com/mia_codes", "vk.com/mia_codes", "https://vk.com/mia_codes"], ["mewe", "name", " Mia ", "Mia", "https://mewe.com"],
  ]) {
    const { profile, secret } = await connectFields(id, { [field]: typed });
    expect([profile.handle, secret, platform(id).composeUrl!(profile, "post")]).toEqual([handle, undefined, opens]);
  }
  await expect(connectFields("skool", { group: "my group!" })).rejects.toThrow("skool.com/your-group");
});
