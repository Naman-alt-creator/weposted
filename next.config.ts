import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false, // the badge would cover the sidebar; errors still show
  outputFileTracingIncludes: { "/**": ["./migrations/*.sql"] }, // read from disk at startup
  // PGlite ships WebAssembly and must be loaded by Node, not bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default config;
