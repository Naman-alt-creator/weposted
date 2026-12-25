// Post ideas from what someone shipped: reading the link, and keeping only ideas that rest on real lines.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isLink } from "@/core/links";
import { feedText, githubPlaces, readSource } from "@/core/source";
import { ok, person } from "./helpers";

const NOTES = "- Onboarding now takes 3 steps instead of 9, because half of new teams never finished it\n- Bump eslint\n- Export works for workspaces with more than 10,000 posts";

describe("what counts as a link", () => {
  it("is one address and nothing else", () => {
    for (const x of ["https://acme.test/changelog", "acme.dev/changelog", "github.com/acme/app", "http://localhost:3000/x"]) expect(isLink(x), x).toBe(true);
    for (const x of ["We shipped acme.dev today", "v1.2.3", "Faster exports", "https://a.test and https://b.test"]) expect(isLink(x), x).toBe(false);
  });
});

describe("GitHub links", () => {
  const at = (link: string) => githubPlaces(link)?.map((p) => p.url);
  it("reads releases first, then commits", () => {
    const both = ["https://github.com/acme/app/releases.atom", "https://github.com/acme/app/commits.atom"];
    for (const x of ["github.com/acme/app", "https://github.com/acme/app.git", "https://github.com/acme/app/releases"]) expect(at(x), x).toEqual(both);
  });
  it("reads one file or one release when the link names it", () => {
    expect(at("https://github.com/acme/app/blob/main/docs/CHANGELOG.md")).toEqual(["https://raw.githubusercontent.com/acme/app/main/docs/CHANGELOG.md"]);
    expect(githubPlaces("https://github.com/acme/app/releases/tag/v2")![0]).toEqual({ url: "https://github.com/acme/app/releases.atom", only: "https://github.com/acme/app/releases/tag/v2" });
  });
  it("leaves other sites and pages alone", () => {
    for (const x of ["https://github.com/acme", "https://acme.dev/a/b", "https://notgithub.com/acme/app", "https://github.com/acme/app/pull/4"]) expect(at(x), x).toBeUndefined();
  });
});

describe("feeds", () => {
  const entry = (v: string, html: string) => `<entry><link href="https://github.com/acme/app/releases/tag/${v}"/><title>${v}</title><content type="html">${html.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</content></entry>`;
  const feed = `<feed><title>Release notes</title>${entry("v2", "<ul><li>Faster &amp; smaller</li></ul>")}${entry("v2.1", "<p>Fixes</p>")}</feed>`;
  it("become plain text, one entry or all", () => {
    expect(feedText(feed)).toBe("v2\nFaster & smaller\n\nv2.1\nFixes");
    expect(feedText(feed, "https://github.com/acme/app/releases/tag/v2")).toBe("v2\nFaster & smaller");
  });
  it("leave out other people's email addresses and the repeated first line of a commit", () => {
    expect(feedText(`<feed><entry><title> Add export </title><content type="html">&lt;pre&gt;Add export\n\nTeams asked for it.\n\nCo-authored-by: Ana &amp;lt;ana@acme.test&amp;gt;&lt;/pre&gt;</content></entry></feed>`)).toBe("Add export\nTeams asked for it.");
  });
  it("can be RSS", () => {
    expect(feedText("<rss><channel><item><title><![CDATA[Big news]]></title><description><![CDATA[<p>It works</p>]]></description></item></channel></rss>")).toBe("Big news\nIt works");
  });
});

describe("reading a link", () => {
  let server: http.Server;
  let address = "";
  beforeAll(async () => {
    process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS = "true";
    server = http.createServer((req, res) => {
      res.setHeader("content-type", req.url === "/raw.md" ? "text/plain" : "text/html");
      res.end(req.url === "/raw.md" ? NOTES : req.url === "/empty" ? "<html><script>app()</script></html>" : `<html><title>Changelog</title><p>${NOTES}</p></html>`);
    }).listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => { server.close(); delete process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS; });

  it("handles pages and plain files, and says when a page has nothing to read", async () => {
    expect((await readSource(`${address}/changelog`)).text).toMatch(/^Title: Changelog\n[^<]*3 steps/);
    expect((await readSource(`${address}/raw.md`)).text).toBe(NOTES);
    await expect(readSource(`${address}/empty`)).rejects.toThrow(/isn't enough text/);
    await expect(readSource("linkedin.com/in/ana")).rejects.toThrow(/LinkedIn doesn't let other apps/);
  });
  it("refuses private addresses", async () => {
    delete process.env.WEPOSTED_ALLOW_PRIVATE_HOSTS;
    await expect(readSource(`${address}/changelog`)).rejects.toThrow(/not a public address/);
  });
});

describe("ai.ideas", () => {
  it("finds ideas in pasted notes and gives each a prompt to write from", async () => {
    const { web } = await person("shipper");
    const r = ok(await web("POST", "/ai/ideas", { source: NOTES }));
    expect(r.link).toBeNull();
    expect(r.ideas.length).toBeGreaterThan(0);
    for (const idea of r.ideas) {
      for (const l of idea.lines) expect(NOTES).toContain(l);
      expect(idea.prompt).toContain(idea.lines[0]);
    }
  });
});
