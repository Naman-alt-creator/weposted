// A content strategy from one link: what gets read, what gets kept, and what approving changes.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { splitSource, walled } from "@/core/links";
import { htmlToText } from "@/core/safe-fetch";
import { feedOf, worthReading } from "@/core/source";
import { getBrand } from "@/core/versions";
import { ok, person } from "./helpers";

const PAGE = (body: string) => `<html><head><title>Acme</title><meta name="description" content="Payroll for small bakeries"></head><body>${body}</body></html>`;
const LONG = "We run payroll for bakeries with fewer than ten people, because most payroll tools assume an office. ".repeat(3);
const seen: string[] = [];
let server: http.Server;
let address = "";

beforeAll(async () => {
  process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS = "true";
  server = http.createServer((req, res) => {
    seen.push(req.url!);
    res.setHeader("content-type", "text/html");
    if (req.url === "/@ana") { res.end(`<html><head><title>Ana (@ana)</title><meta content="Baker &amp;#38; maker of Acme" name="description"><link href="/comments.rss" rel="alternate" type="application/rss+xml"><link href="/@ana.rss" rel="alternate" type="application/rss+xml"></head><body><a href="/about">About this network</a>Log in to follow</body></html>`.replace("&amp;#38;", "&#38;")); return; }
    if (req.url === "/@ana.rss") { res.end(`<rss><channel><item><description>&lt;p&gt;We paid every baker on time for the third year running, and here is the checklist we use.&lt;/p&gt;</description></item><item><description>&lt;p&gt;Most payroll tools assume an office. A bakery starts at three in the morning.&lt;/p&gt;</description></item></channel></rss>`); return; }
    if (req.url === "/locked") { res.statusCode = 403; res.end("no"); return; }
    if (req.url === "/broken-about" || req.url === "/pricing") { res.statusCode = 500; res.end("no"); return; }
    res.end(req.url === "/thin" ? PAGE("Hi") : req.url === "/about" ? PAGE(`<p>Two former bakers started Acme after a missed payday in 2019.</p><p>${LONG}</p>`) : PAGE(`<p>${LONG}</p><a href="/about">About</a><a href="/pricing">Pricing</a><a href="/login">Log in</a><a href="https://elsewhere.test/about">Partner</a>`));
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); delete process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS; });

describe("choosing pages", () => {
  it("prefers pages about the company, on the same site, near the top", () => {
    const links = ["/blog/one-post", "/pricing", "/about-us/", "https://acme.test/about-us", "/for-bloggers", "/login", "/", "https://other.test/about", "/features?ref=1&amp;x=2", "/story.pdf", "mailto:a@acme.test", "/case-studies"];
    expect(worthReading(links.map((h) => `<a class="x" href="${h}">x</a>`).join(""), "https://acme.test/")).toEqual(["https://acme.test/about-us/", "https://acme.test/features", "https://acme.test/pricing", "https://acme.test/case-studies"]);
  });
});

describe("what someone pastes", () => {
  it("tells links from words", () => {
    expect(splitSource(" acme.test ")).toEqual({ links: ["acme.test"], words: "" });
    expect(splitSource("https://acme.test/about\ngithub.com/acme, (bsky.app/profile/ana.test)")).toEqual({ links: ["https://acme.test/about", "github.com/acme", "bsky.app/profile/ana.test"], words: "" });
    const said = "I run acme.test, payroll for small bakeries built with Node.js.It pays on time. ana@acme.test";
    expect(splitSource(said)).toEqual({ links: ["acme.test"], words: said });
    expect(splitSource("my site: acme.test").words).toBe("");
    expect(splitSource("@ana")).toEqual({ links: [], words: "" });
  });
  it("knows the networks that can't be read", () => {
    expect(["linkedin.com/in/ana", "https://www.x.com/ana", "m.facebook.com/ana", "notx.com", "acme.test", "not a link"].map(walled)).toEqual(["LinkedIn", "X", "Facebook", undefined, undefined, undefined]);
  });
  it("reads what a page says about itself, however it is written or cut short", () => {
    expect(htmlToText(`<title>A\n b</title><meta content="It&#39;s &quot;fine&quot;" name="description"><p>One</p><script>var junk = 1`)).toBe(`Title: A b\nDescription: It's "fine"\nOne`);
    expect(feedOf(`<link rel="alternate" type="application/rss+xml" href="/comments/feed/"><link rel="alternate" type="application/rss+xml" href="/feed/?a=1&amp;b=2">`, "https://acme.test/blog")).toBe("https://acme.test/feed/?a=1&b=2");
    expect(feedOf(`<link rel="self" type="application/atom+xml" href="/x">`, "https://acme.test")).toBeNull();
  });
});

describe("strategy", () => {
  it("starts from a profile, and leaves the rest of the network alone", async () => {
    const { web } = await person("profiled");
    seen.length = 0;
    const s = ok(await web("POST", "/strategy", { link: `${address}/@ana` })).strategy;
    expect(s.pages).toEqual([`${address}/@ana`]);
    expect(seen).toEqual(["/@ana", "/@ana.rss"]);
    expect(s.about).toBe("Baker & maker of Acme");
    expect(s.ideas[0].lines[0]).toMatch(/third year running/);
  });
  it("starts from a few words, and keeps the website there was", async () => {
    const { web } = await person("wordy");
    ok(await web("PATCH", "/brand", { website: "https://old.test" }));
    const said = "I run a two-person bakery and write about paying people on time.";
    const s = ok(await web("POST", "/strategy", { link: said })).strategy;
    expect(s).toMatchObject({ source: said, link: "", pages: [], skipped: [], about: said });
    ok(await web("POST", "/strategy/approve"));
    expect(ok(await web("GET", "/brand"))).toMatchObject({ website: "https://old.test", about: said });
  });
  it("works from what it can read, and says what it couldn't", async () => {
    const { web } = await person("mixed");
    const s = ok(await web("POST", "/strategy", { link: `linkedin.com/in/ana ${address}/locked ${address}/about ${address}/four` })).strategy;
    expect(s.pages[0]).toBe(`${address}/about`);
    expect(s.skipped.map((x: any) => x.why)).toEqual(["LinkedIn doesn't let other apps read profiles.", "127.0.0.1 doesn't let other apps read its pages.", "Only the first 3 links are read."]);
    expect(ok(await web("GET", "/strategy")).strategy.skipped).toHaveLength(3);
    for (const [link, why] of [["linkedin.com/in/ana", /LinkedIn doesn't let.*Add another link, or say in a line/], [`${address}/locked`, /doesn't let other apps read its pages/], ["@ana", /full address of that profile/], ["hello", /Paste a link, or say/]] as const) {
      const r = await web("POST", "/strategy", { link });
      expect(r.status).toBe(400);
      expect(r.data.error.message).toMatch(why);
    }
  });
  it("is drafted, changed and approved without touching the brand voice early", async () => {
    const { web, workspaceId } = await person("planner");
    expect(ok(await web("GET", "/strategy")).strategy).toBeNull();
    expect((await web("POST", "/strategy/approve")).status).toBe(404);
    ok(await web("PATCH", "/brand", { tone: "Dry and short" }));
    ok(await web("PATCH", "/workspace", { pillars: ["Hiring"] }));

    const made = ok(await web("POST", "/strategy", { link: address })).strategy;
    expect(made.pages).toEqual([`${address}/`, `${address}/about`]); // the broken page is skipped
    expect(seen).not.toContain("/login");
    expect(made.approvedAt).toBeNull();
    expect(made.ideas.length).toBeGreaterThan(0);

    expect(ok(await web("GET", "/brand")).about).toBe("");

    ok(await web("PATCH", "/strategy", { message: "Payroll built for bakeries", tone: "", audience: "Bakery owners", topics: [{ name: "Payday", why: "" }, { name: "Hiring", why: "" }] }));
    expect((await getBrand(workspaceId)).message).toBe("");
    expect(ok(await web("POST", "/strategy/approve")).strategy.approvedAt).toBeTruthy();
    const brand = await getBrand(workspaceId);
    expect(brand).toMatchObject({ audience: "Bakery owners", tone: "Dry and short", message: "Payroll built for bakeries" }); // an empty field erases nothing
    expect(ok(await web("GET", "/workspace")).pillars).toEqual(["Payday", "Hiring"]);

    // Working through the ideas keeps the approval. Changing the plan asks again.
    expect(ok(await web("PATCH", "/strategy", { perWeek: 2, ideas: made.ideas })).strategy.approvedAt).toBeTruthy();
    expect(ok(await web("PATCH", "/strategy", { message: "Something else" })).strategy.approvedAt).toBeNull();
  });
  it("says why a link can't be used, and keeps the strategy there was", async () => {
    const { web } = await person("replanner");
    const first = ok(await web("POST", "/strategy", { link: address })).strategy;
    expect((await web("POST", "/strategy", { link: "linkedin.com/in/ana" })).data.error.message).toMatch(/LinkedIn doesn't let other apps/);
    expect((await web("POST", "/strategy", { link: `${address}/thin` })).data.error.message).toMatch(/isn't enough text/);
    expect(ok(await web("GET", "/strategy")).strategy.createdAt).toBe(first.createdAt);
  });
  it("is private to its workspace", async () => {
    const { web } = await person("neighbour");
    expect(ok(await web("GET", "/strategy")).strategy).toBeNull();
    expect((await web("PATCH", "/strategy", { message: "x" })).status).toBe(404);
  });
});
