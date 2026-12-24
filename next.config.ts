import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false, // the badge would cover the sidebar; errors still show
  outputFileTracingIncludes: { "/**": ["./migrations/*.sql"] }, // read from disk at startup
  // "/" is the public page (public/landing.html) until you sign in, then the app.
  rewrites: async () => ({
    beforeFiles: [{
      source: "/", destination: "/landing.html",
      missing: ["authjs.session-token", "__Secure-authjs.session-token"].map((key) => ({ type: "cookie" as const, key })),
    }],
    afterFiles: [], fallback: [],
  }),
  // PGlite ships WebAssembly and must be loaded by Node, not bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default config;
