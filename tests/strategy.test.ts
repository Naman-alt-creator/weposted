// A content strategy from one link: what gets read, what gets kept, and what approving changes.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { worthReading } from "@/core/source";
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

describe("strategy", () => {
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
    expect(made.ideas[0].weekday).toBe(1);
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
