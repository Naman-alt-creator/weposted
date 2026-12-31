// A content strategy from one link: what gets read, what gets kept, and what approving changes.
import { scriptsOf, scriptText } from "@/core/script-text";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { walled, websiteOf } from "@/core/links";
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
    if (req.url === "/app") { res.end(`<html><title>Acme</title><div id="root"></div><script type="module" src="/app.js"></script></html>`); return; }
    if (req.url === "/app.js") { res.setHeader("content-type", "text/javascript"); res.end(`x({children:"Acme runs payroll for small bakeries in one place."});y({children:"${LONG}"})`); return; }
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

describe("the address someone gives", () => {
  it("takes one website and nothing else", () => {
    expect(websiteOf(" acme.test ")).toEqual({ link: "acme.test", why: "" });
    expect(websiteOf("https://www.acme.test/en?x=1").link).toBe("https://www.acme.test/en?x=1");
    for (const [said, why] of [["", /Add the address/], ["hello", /isn't a website address/], ["I run a bakery at acme.test", /isn't a website address/], ["acme.test other.test", /one website address/], ["ana@acme.test", /isn't a website/], ["@ana", /isn't a website/], ["linkedin.com/in/ana", /a page on LinkedIn/], ["https://github.com/acme/app", /a page on GitHub/], ["m.youtube.com/@ana", /a page on YouTube/], ["notx.com", /^$/]] as const) expect(websiteOf(said).why, said).toMatch(why);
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

describe("a site that a script fills in", () => {
  const JS = `const a=e=>s.jsx("div",{className:"flex items-center gap-4 text-sm",children:"Invoices that chase themselves"});s.jsxs("p",{children:["Send one and we remind your client until it\\u2019s paid. ",s.jsx("a",{href:"https://acme.test/x y"})]});({title:"Made for people who work alone",description:'It\\'s free for your first five invoices.'});throw Error("Minified error text here");({label:"rounded-md px-4 py-2 font-medium",path:"M12 4.5v15m7.5-7.5h-15"});s.jsx("i",{children:"Invoices that chase themselves"})`;
  it("gives its words, not its code", () => {
    expect(scriptText(JS).split("\n")).toEqual(["Invoices that chase themselves", "Send one and we remind your client until it\u2019s paid.", "Made for people who work alone", "It's free for your first five invoices."]);
    expect(scriptText(JS, 40)).toBe("Invoices that chase themselves");
  });
  it("reads only the site's own scripts", () => {
    expect(scriptsOf(`<script type="module" crossorigin src="/assets/index-1.js"></script><link rel="modulepreload" href="/assets/vendor.js"><link rel="stylesheet" href="/a.css"><script src="https://cdn.test/x.js"></script><script>1</script>`, "https://acme.test/")).toEqual(["https://acme.test/assets/index-1.js", "https://acme.test/assets/vendor.js"]);
  });
  it("is enough to draft a strategy from", async () => {
    const { web } = await person("only-a-script");
    expect(JSON.stringify(ok(await web("POST", "/strategy", { link: `${address}/app` })))).toContain("127.0.0.1");
  });
});

describe("strategy", () => {
  it("starts from their website only", async () => {
    const { web } = await person("only-a-website");
    for (const [link, why] of [["linkedin.com/in/ana", /a page on LinkedIn/], ["github.com/acme/app", /a page on GitHub/], [`${address} ${address}/about`, /one website address/], ["I run a bakery", /isn't a website address/], [`${address}/locked`, /doesn't let other apps read its pages/]] as const) {
      const r = await web("POST", "/strategy", { link });
      expect(r.status, link).toBe(400);
      expect(r.data.error.message).toMatch(why);
    }
    expect(ok(await web("GET", "/strategy")).strategy).toBeNull();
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
    expect((await web("POST", "/strategy", { link: "linkedin.com/in/ana" })).data.error.message).toMatch(/a page on LinkedIn/);
    expect((await web("POST", "/strategy", { link: `${address}/thin` })).data.error.message).toMatch(/isn't enough text/);
    expect(ok(await web("GET", "/strategy")).strategy.createdAt).toBe(first.createdAt);
  });
  it("is private to its workspace", async () => {
    const { web } = await person("neighbour");
    expect(ok(await web("GET", "/strategy")).strategy).toBeNull();
    expect((await web("PATCH", "/strategy", { message: "x" })).status).toBe(404);
  });
});
