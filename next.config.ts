import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false, // the badge would cover the sidebar; errors still show
  outputFileTracingIncludes: { "/**": ["./migrations/*.sql"] }, // read from disk at startup
  // "/" is always the public page (public/landing.html). The app starts at /home.
  rewrites: async () => ({ beforeFiles: [{ source: "/", destination: "/landing.html" }], afterFiles: [], fallback: [] }),
  redirects: async () => [
    // The public pages have one address, on weposted.app. The app itself still opens at the first one, for people signed in there.
    ...["/", "/features", "/platforms", "/pricing", "/mcp", "/mcp/:agent", "/open-source", "/compare", "/compare/:tool", "/tools", "/tools/:tool", "/blog", "/blog/:post", "/terms", "/privacy", "/refunds"].map((page) => ({ source: page, has: [{ type: "host" as const, value: "weposted.vercel.app" }], destination: `https://weposted.app${page}`, permanent: true })),
    { source: "/landing.html", destination: "/", permanent: true },
    { source: "/agent/aeo", destination: "/agent/seo", permanent: true },
    // Some robots read links out of the page data and keep the backslash that follows them. Vercel answers those with an error, so send them to the page.
    { source: "/:page(\\w[\\w/-]*):slash((?:%5C|%5c|\\\\)+)", destination: "/:page", permanent: true },
    // Addresses from before the redesign, which people may have bookmarked.
    ...[
      ["/create", "/compose"], ["/create/:id", "/compose/:id"], ["/settings/voice", "/settings/brand-voice"],
      ["/settings/preferences", "/settings/workspace"], ["/settings/keys", "/settings/developer"],
      // Pages that became part of another one.
      ["/queue", "/calendar?view=list"], ["/templates", "/drafts"], ["/settings/pillars", "/strategy"], ["/settings/signatures", "/settings"], ["/agents/aeo", "/agents/seo?part=answers"],
    ].map(([source, destination]) => ({ source, destination, permanent: false })),
  ],
  // Another site must not be able to show "Let it use WePosted?" inside itself and trick someone into pressing Allow.
  // The same goes for every other page. Browsers also shouldn't guess file types, or tell other sites which page someone came from.
  headers: async () => [{ source: "/:path*", headers: [
    { key: "x-frame-options", value: "DENY" }, { key: "x-content-type-options", value: "nosniff" }, { key: "referrer-policy", value: "strict-origin-when-cross-origin" },
    { key: "permissions-policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  ] }, { source: "/((?!api/|product-hunt$).*)", headers: [{ key: "content-security-policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" }] }, { source: "/oauth/:path*", headers: [{ key: "x-frame-options", value: "DENY" }, { key: "content-security-policy", value: "frame-ancestors 'none'" }] }],
  // A kept page that is more than 5 minutes old is drawn anew before anyone sees it. Otherwise the first visitor to a post
  // that has just come out could still get the "not found" page kept from before.
  expireTime: 300,
  // Always put a page's title and its one true address in the first piece of HTML. Next.js can send slow ones later, and not every robot waits for them.
  htmlLimitedBots: /.*/,
  // PGlite ships WebAssembly and must be loaded by Node, not bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default config;
