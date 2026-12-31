// Channels connected by signing in, against a pretend internet: permissions, Pages, uploads, waiting and refusals.
import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { freshAccount, saveAccount } from "@/core/accounts";
import { platform } from "@/platforms";
import { image, internet, publish, session, signIn, video } from "./channel-kit";
import { ok, person, png, upload } from "./helpers";

vi.mock("@/core/safe-fetch", async (original) => ({ ...(await original<object>()), publicRequest: vi.fn(), safeFetch: vi.fn() }));
let net: ReturnType<typeof internet> | undefined;
afterEach(() => { net?.restore(); net = undefined; });
const APP = { clientId: "id", clientSecret: "shh", redirectUri: "https://weposted.example.com/cb", meta: {} };
const ask = (id: string) => new URL(signIn(id).authorizeUrl({ ...APP, state: "st", challenge: "ch" }));
const code = { ...APP, code: "c0de", verifier: "ver" };

it.each(["linkedinpages", "instagram", "facebook", "tiktok", "youtube", "pinterest", "googlebusiness", "tumblr", "dribbble", "twitch", "kick"])("%s: the sign-in address carries the state and never the app's secret", (id) => {
  const url = ask(id);
  expect(url.protocol).toBe("https:");
  expect(url.searchParams.get("state")).toBe("st");
  expect(url.searchParams.get("client_id") ?? url.searchParams.get("client_key")).toBe("id");
  expect(url.searchParams.get("redirect_uri")).toBe(APP.redirectUri);
  expect(url.searchParams.get("scope")).toBeTruthy();
  expect(url.toString()).not.toContain("shh");
});

describe("LinkedIn Pages", () => {
  it("offers the Pages the person may post to, and posts as the Page", async () => {
    net = internet({
      "GET /organizationAcls": { json: { elements: [{ role: "ADMINISTRATOR", organization: "urn:li:organization:1" }, { role: "ANALYST", organization: "urn:li:organization:2" }] } },
      "GET /organizations/1": { json: { localizedName: "WePosted", vanityName: "weposted" } }, "POST /rest/posts": { status: 201, headers: { "x-restli-id": "urn:li:share:77" } },
      "GET /organizationalEntityShareStatistics": { json: { elements: [{ totalShareStatistics: { impressionCount: 90, uniqueImpressionsCount: 60, likeCount: 4, commentCount: 2, shareCount: 1, clickCount: 8 } }] } }, "GET /networkSizes": { json: { firstDegreeSize: 31 } },
    });
    const pages = await signIn("linkedinpages").destinations("t", {});
    expect(pages).toMatchObject([{ externalId: "urn:li:organization:1", handle: "WePosted" }]);
    expect(await publish("linkedinpages", { externalId: pages[0].externalId })).toMatchObject({ externalId: "urn:li:share:77" });
    expect(net.json("/rest/posts").author).toBe("urn:li:organization:1");
    const s = session({ externalId: pages[0].externalId });
    expect(await platform("linkedinpages").fetchMetrics!(s, "urn:li:share:77")).toEqual({ impressions: 90, reach: 60, likes: 4, comments: 2, shares: 1, clicks: 8 });
    expect(net.to("ShareStatistics")[0].url).toContain("shares=List(urn%3Ali%3Ashare%3A77)");
    expect(await platform("linkedinpages").fetchFollowers!(s)).toBe(31);
  });
  it("still posts as the person from a personal profile", async () => {
    net = internet({ "POST /rest/posts": { status: 201, headers: { "x-restli-id": "urn:li:share:1" } } });
    await publish("linkedin", { externalId: "abc" });
    expect(net.json("/rest/posts").author).toBe("urn:li:person:abc");
  });
});

describe("Facebook Pages", () => {
  it("swaps for lasting access and keeps each Page's own token", async () => {
    net = internet({
      "POST /oauth/access_token": (r) => ({ json: r.body.includes("fb_exchange_token") ? { access_token: "long", expires_in: 5_000_000 } : { access_token: "short" } }),
      "GET /me/accounts": { json: { data: [{ id: "1", name: "Shop", access_token: "page-1", tasks: ["CREATE_CONTENT"] }, { id: "2", name: "Read only", access_token: "page-2", tasks: ["ANALYZE"] }] } },
    });
    const t = await signIn("facebook").exchange(code);
    expect(t.accessToken).toBe("long");
    expect(await signIn("facebook").destinations(t.accessToken, {})).toMatchObject([{ externalId: "1", accessToken: "page-1" }]);
  });
  it("uploads pictures unseen, publishes once with all of them, then comments", async () => {
    let n = 0;
    net = internet({ "POST /1/photos": () => ({ json: { id: `ph${++n}` } }), "POST /1/feed": { json: { id: "1_9" } }, "POST /1_9/comments": { json: { id: "c" } } });
    expect(await publish("facebook", { externalId: "1", media: [await image(), await image()], firstComment: "The link" })).toMatchObject({ externalId: "1_9", url: "https://www.facebook.com/1_9" });
    expect(net.form("/1/photos").published).toBe("false");
    expect(net.form("/1/feed")).toMatchObject({ message: "Hello there", "attached_media[0]": '{"media_fbid":"ph1"}', "attached_media[1]": '{"media_fbid":"ph2"}' });
    expect(net.form("/comments").message).toBe("The link");
  });
  it("still reports likes when Facebook shares no insights for a small Page", async () => {
    net = internet({ "GET /insights": { status: 400, json: { error: { message: "no insights", code: 100 } } }, "GET /1_9": { json: { reactions: { summary: { total_count: 5 } }, comments: { summary: { total_count: 2 } } } } });
    expect(await platform("facebook").fetchMetrics!(session(), "1_9")).toEqual({ likes: 5, comments: 2, shares: undefined });
  });
});

describe("Instagram", () => {
  it("prepares the picture, waits for it, then publishes", async () => {
    let looks = 0;
    net = internet({ "POST /9/media_publish": { json: { id: "ig1" } }, "POST /9/media": { json: { id: "box" } }, "GET /box": () => ({ json: { status_code: ++looks > 1 ? "FINISHED" : "IN_PROGRESS" } }), "GET /ig1": { json: { permalink: "https://www.instagram.com/p/x/" } } });
    const pic = await image();
    expect(await publish("instagram", { externalId: "9", media: [pic] })).toMatchObject({ externalId: "ig1", url: "https://www.instagram.com/p/x/" });
    expect(new URLSearchParams(net.to("/9/media", "POST")[0].body).get("image_url")).toMatch(/\.jpg$/); // the only kind Instagram takes
    expect(net.to("media_publish")).toHaveLength(1);
  });
});

describe("Google", () => {
  it("says so when a permission was left unticked", async () => {
    net = internet({ "POST oauth2.googleapis.com/token": { json: { access_token: "a", refresh_token: "r", expires_in: 3599, scope: "https://www.googleapis.com/auth/youtube.readonly" } } });
    await expect(signIn("youtube").exchange(code)).rejects.toThrow("every box");
    expect(ask("youtube").searchParams.get("access_type")).toBe("offline");
  });
  it("YouTube: opens an upload with the details, then sends the video once", async () => {
    net = internet({ "POST /upload/youtube/v3/videos": { headers: { location: "https://upload.test/session" } }, "PUT upload.test/session": { json: { id: "vid" } }, "GET /videos?": { json: { items: [{ statistics: { viewCount: "12", commentCount: "3" } }] } } });
    expect(await publish("youtube", { title: "a < b", media: [video()], settings: { madeForKids: "no" } })).toMatchObject({ externalId: "vid", url: "https://www.youtube.com/shorts/vid" });
    expect(net.json("/upload/youtube")).toEqual({ snippet: { title: "a ‹ b", description: "Hello there" }, status: { privacyStatus: "public", selfDeclaredMadeForKids: false } });
    expect(await platform("youtube").fetchMetrics!(session(), "vid")).toEqual({ impressions: 12, likes: undefined, comments: 3 }); // hidden likes are not zero likes
  });
  it("Google Business: lists each place once, turns a link into a button, and reports a rejection", async () => {
    let state = "LIVE";
    net = internet({
      "GET /v1/accounts/": { json: { locations: [{ name: "locations/5", title: "Mia's café" }] } }, "GET /v1/accounts": { json: { accounts: [{ name: "accounts/1" }, { name: "accounts/2" }] } },
      "POST /localPosts": () => ({ json: { name: "accounts/1/locations/5/localPosts/7", state, searchUrl: "https://local.google.com/x" } }),
    });
    const places = await signIn("googlebusiness").destinations("t", {});
    expect(places).toEqual([{ externalId: "accounts/1/locations/5", handle: "Mia's café", name: "Mia's café" }]);
    const o = { externalId: places[0].externalId, text: "New hours. https://cafe.test" };
    expect(await publish("googlebusiness", o)).toMatchObject({ url: "https://local.google.com/x" });
    expect(net.json("/localPosts").callToAction).toEqual({ actionType: "LEARN_MORE", url: "https://cafe.test" });
    state = "REJECTED";
    const e = await publish("googlebusiness", o).catch((x) => x);
    expect(e).toMatchObject({ kind: "invalid" });
    expect(e.live.size).toBe(0); // so the person may change it and try again
  });
});

describe("TikTok", () => {
  const choice = { privacy: "SELF_ONLY" };
  const routes = (statuses: object[]) => ({
    "POST /creator_info/query/": { json: { data: { creator_username: "mia", creator_nickname: "Mia", privacy_level_options: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"] }, error: { code: "ok" } } },
    "POST /video/init/": { json: { data: { publish_id: "pub", upload_url: "https://up.tiktok.test/x" }, error: { code: "ok" } } }, "PUT up.tiktok.test": { status: 201 },
    "POST /content/init/": { json: { data: { publish_id: "pub" }, error: { code: "ok" } } }, "POST /status/fetch/": () => ({ json: { data: statuses.length > 1 ? statuses.shift() : statuses[0], error: { code: "ok" } } }),
  });
  it("offers only the audiences this account may use, and asks each time", async () => {
    net = internet(routes([]));
    expect(await platform("tiktok").choices!.privacy(session())).toEqual([{ id: "PUBLIC_TO_EVERYONE", name: "Everyone" }, { id: "SELF_ONLY", name: "Only me" }]);
    expect(platform("tiktok").askEachTime).toEqual(["privacy"]);
  });
  it("sends a big video in parts that add up, and waits until it is live", async () => {
    const MB = 1024 * 1024, size = 70 * MB;
    net = internet(routes([{ status: "PROCESSING_UPLOAD" }, { status: "PUBLISH_COMPLETE", publicaly_available_post_id: ["7412345678901234567"] }]));
    expect(await publish("tiktok", { handle: "@mia", media: [video(size)], settings: choice })).toMatchObject({ externalId: "7412345678901234567", url: "https://www.tiktok.com/@mia/video/7412345678901234567" });
    expect(net.json("/video/init/")).toMatchObject({ post_info: { privacy_level: "SELF_ONLY", disable_comment: true, disable_duet: true }, source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: 32 * MB, total_chunk_count: 2 } });
    expect(net.to("up.tiktok.test").map((s) => s.headers.get("content-range"))).toEqual([`bytes 0-${32 * MB - 1}/${size}`, `bytes ${32 * MB}-${size - 1}/${size}`]);
  });
  it("shares photos by address, and lets the person try again after a refusal", async () => {
    net = internet(routes([{ status: "FAILED", fail_reason: "picture_size_check_failed" }]));
    const e = await publish("tiktok", { format: "photos", media: [await image()], settings: choice }).catch((x) => x);
    expect(e).toMatchObject({ kind: "invalid", message: "TikTok refused this post (picture size check failed)." });
    expect(e.live.size).toBe(0);
    expect(net.json("/content/init/")).toMatchObject({ media_type: "PHOTO", post_mode: "DIRECT_POST", source_info: { source: "PULL_FROM_URL", photo_cover_index: 0 } });
  });
});

describe("Pinterest", () => {
  it("pins to the chosen board with the text's link", async () => {
    net = internet({ "POST /v5/pins": { json: { id: "p1" } } });
    expect(await publish("pinterest", { text: "A guide. https://a.test/x.", media: [await image()], settings: { board: "b1" } })).toMatchObject({ externalId: "p1", url: "https://www.pinterest.com/pin/p1/" });
    expect(net.json("/v5/pins")).toMatchObject({ board_id: "b1", link: "https://a.test/x", alt_text: "A green square", media_source: { source_type: "image_base64", content_type: "image/png" } });
  });
  it("uploads a video to storage without our token, then waits for it", async () => {
    let looks = 0;
    net = internet({ "POST /v5/media": { json: { media_id: "77", upload_url: "https://s3.test/up", upload_parameters: { key: "k1", policy: "p" } } }, "POST s3.test": { status: 204 }, "GET /v5/media/77": () => ({ json: { status: ++looks > 1 ? "succeeded" : "processing" } }), "POST /v5/pins": { json: { id: "p2" } } });
    await publish("pinterest", { media: [video()], settings: { board: "b1" } });
    const [s3] = net.to("s3.test");
    expect(s3.headers.get("authorization")).toBeNull();
    expect(s3.body.indexOf('name="policy"')).toBeLessThan(s3.body.indexOf('name="file"'));
    expect(net.to("s3.test")).toHaveLength(1);
  });
});

describe("Tumblr", () => {
  it("sends blocks of text, the picture and the tags", async () => {
    net = internet({ "POST /posts": { status: 201, json: { response: { id: "812345678901234567" } } } });
    expect(await publish("tumblr", { externalId: "t:abc", handle: "miablog", text: "One\n\nTwo\n\n#art #dev", media: [await image()] })).toMatchObject({ url: "https://www.tumblr.com/miablog/812345678901234567" });
    const { body } = net.to("/blog/t%3Aabc/posts")[0];
    const sent = JSON.parse(body.match(/\{"content".*\}/)![0]);
    expect(sent).toMatchObject({ state: "published", tags: "art,dev", content: [{ type: "image", media: [{ identifier: "file0", width: 800 }], alt_text: "A green square" }, { type: "text", text: "One" }, { type: "text", text: "Two" }] });
  });
  it("renews blogs from one sign-in together, because its refresh token works once", async () => {
    vi.stubEnv("TUMBLR_CLIENT_ID", "id"); vi.stubEnv("TUMBLR_CLIENT_SECRET", "shh");
    let live = "r1", n = 1;
    net = internet({ "POST /oauth2/token": (r) => (new URLSearchParams(r.body).get("refresh_token") === live ? { json: { access_token: `a${++n}`, refresh_token: (live = `r${n}`), expires_in: 2520 } } : { status: 400, json: { error: "invalid_grant" } }) });
    const { workspaceId } = await person("tess");
    const soon = () => new Date(Date.now() + 30_000);
    // Several blogs in one brand are from before WePosted kept to one, so each is made elsewhere and moved in.
    const add = async (name: string, refreshToken = "r1") => {
      const made = await saveAccount((await person(`tess-${name}`)).workspaceId, "tumblr", { externalId: name, handle: name, name }, { accessToken: "a1", refreshToken, expiresAt: soon() });
      return (await (await getDb()).update(schema.accounts).set({ workspaceId }).where(eq(schema.accounts.id, made.id)).returning())[0];
    };
    const [one, two, other] = [await add("one"), await add("two"), await add("other", "someone-else")];
    const [a, b] = await Promise.all([freshAccount(one.id), freshAccount(two.id)]);
    expect([a.status, b.status]).toEqual(["active", "active"]);
    expect(net.to("/oauth2/token")).toHaveLength(1);
    const db = await getDb();
    expect((await db.select().from(schema.accounts).where(eq(schema.accounts.id, other.id)))[0].tokenIssuedAt).toEqual(other.tokenIssuedAt);
    await db.update(schema.accounts).set({ expiresAt: soon() }).where(eq(schema.accounts.id, two.id));
    expect((await freshAccount(two.id)).status).toBe("active"); // the renewed token was shared
    vi.unstubAllEnvs();
  });
});

describe("Dribbble", () => {
  it("sends one of the two sizes Dribbble takes, and finds the shot's address", async () => {
    net = internet({ "POST /v2/shots": { status: 202, headers: { location: "https://api.dribbble.com/v2/shots/4242" } }, "GET /v2/user": { json: { id: 1, login: "mia", can_upload_shot: false } } });
    expect(await publish("dribbble", { text: "A calmer table.\n#dashboard", media: [await image("x", 1600, 1200)] })).toMatchObject({ externalId: "4242", url: "https://dribbble.com/shots/4242" });
    const { body } = net.to("/v2/shots")[0];
    expect(body).toMatch(/name="tags\[\]"\r\n\r\ndashboard/);
    await expect(signIn("dribbble").destinations("t", {})).rejects.toThrow("doesn't let this account upload");
  });
});

describe("Twitch and Kick", () => {
  it("Twitch: writes one line in the person's own chat, and names the app on every request", async () => {
    vi.stubEnv("TWITCH_CLIENT_ID", "app1");
    net = internet({
      "POST /oauth2/token": { json: { access_token: "a", refresh_token: "r", expires_in: 14000, scope: ["user:write:chat"] } }, "GET /users": { json: { data: [{ id: "77", login: "mia", display_name: "Mia" }] } },
      "POST /chat/messages": { json: { data: [{ message_id: "m-1", is_sent: true }] } }, "GET /channels/followers": { json: { total: 42, data: [] } },
    });
    expect(await signIn("twitch").exchange(code)).toMatchObject({ accessToken: "a", refreshToken: "r", scopes: "user:write:chat" });
    const [me] = await signIn("twitch").destinations("a", {});
    expect(me).toMatchObject({ externalId: "77", handle: "mia" });
    expect(await publish("twitch", { externalId: "77", text: "New build is live.\n\nweposted.test" })).toMatchObject({ externalId: "m-1", url: "https://www.twitch.tv/mia" });
    expect(net.json("/chat/messages")).toEqual({ broadcaster_id: "77", sender_id: "77", message: "New build is live. weposted.test" });
    expect(await platform("twitch").fetchFollowers!(session({ externalId: "77" }))).toBe(42);
    for (const r of net.to("api.twitch.tv")) expect(r.headers.get("client-id")).toBe("app1");
    vi.unstubAllEnvs();
  });
  it("Twitch: says why a message was not shown, and never repeats one a moderator may still approve", async () => {
    let code = "slow_mode";
    net = internet({ "POST /chat/messages": () => ({ json: { data: [{ message_id: "", is_sent: false, drop_reason: { code, message: "This room is in slow mode." } }] } }) });
    await expect(publish("twitch", {})).rejects.toMatchObject({ kind: "invalid", message: expect.stringContaining("slow mode") });
    code = "automod_held";
    await expect(publish("twitch", {})).rejects.toMatchObject({ kind: "uncertain" });
  });
  it("Kick: proves it asked for the sign-in, finds the channel and writes in its chat", async () => {
    net = internet({
      "POST /oauth/token": { json: { access_token: "a", refresh_token: "r", expires_in: 7200, scope: "chat:write" } }, "GET /v1/users": { json: { data: [{ user_id: 9, name: "Mia" }] } }, "GET /v1/channels": { json: { data: [{ slug: "mia-codes" }] } },
      "POST /v1/chat": { json: { data: { is_sent: true, message_id: "k-1" } } },
    });
    expect(ask("kick").searchParams.get("code_challenge")).toBe("ch");
    await signIn("kick").exchange(code);
    expect(net.form("/oauth/token")).toMatchObject({ code_verifier: "ver", client_secret: "shh" });
    expect(await signIn("kick").destinations("a", {})).toMatchObject([{ externalId: "9", handle: "mia-codes" }]);
    expect(await publish("kick", { externalId: "9", handle: "mia-codes", text: "Live\nnow" })).toMatchObject({ externalId: "k-1", url: "https://kick.com/mia-codes" });
    expect(net.json("/v1/chat")).toEqual({ broadcaster_user_id: 9, type: "user", content: "Live now" });
  });
});

describe("what a new version starts with", () => {
  it("keeps the last board, asks again for what must be asked, and leaves out files a channel can't carry", async () => {
    const { web } = await person("vera");
    const post = async (platformId: string, more: object = {}) => {
      const p = ok(await web("POST", "/posts", { body: "Original", mediaIds: [media.id] }));
      return ok(await web("POST", `/posts/${p.id}/versions`, { platform: platformId, ...more }));
    };
    const media = await upload(web, await png(800, 800));
    for (const platformId of ["pinterest", "tiktok", "youtube"]) ok(await web("POST", "/accounts/sandbox", { platform: platformId }));
    await post("pinterest", { settings: { board: "b9" } });
    expect((await post("pinterest")).settings).toEqual({ board: "b9" });
    await post("tiktok", { settings: { privacy: "SELF_ONLY", comments: true } });
    const next = await post("tiktok");
    expect(next.settings).toEqual({ comments: true });
    expect(next.issues.map((i: { message: string }) => i.message)).toContain('Choose "Who can see this" for TikTok.');
    expect((await post("youtube")).media).toEqual([]); // a picture can't be a Short
  });
});
