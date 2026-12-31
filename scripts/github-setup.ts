// Makes this server's own GitHub App, so people connect the Coding agent with one button.
// It opens a page on this computer, GitHub shows the filled-in App, you press Create, and the keys land in .env (or in Vercel).
//   npm run github:setup -- https://your-address            keys go to .env
//   npm run github:setup -- https://your-address --vercel   keys go to the linked Vercel project
// No key is ever printed.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { manifestFor, namesFrom } from "../src/core/github-manifest";

const site = (process.argv.slice(2).find((a) => /^https?:\/\//.test(a)) ?? process.env.WEPOSTED_URL ?? "").replace(/\/+$/, "");
const toVercel = process.argv.includes("--vercel"), PORT = 4123, here = `http://localhost:${PORT}`, state = randomBytes(16).toString("hex");
if (!site) { console.error("Add the address of your server: npm run github:setup -- https://your-address"); process.exit(1); }
if (!toVercel && existsSync(".env") && /^GITHUB_APP_ID=\S/m.test(readFileSync(".env", "utf8"))) { console.error(".env already has a GitHub App. Remove its GITHUB_APP_ lines first."); process.exit(1); }

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const page = (body: string) => `<!doctype html><meta charset="utf-8"><title>WePosted</title><body style="font:16px/1.5 system-ui;max-width:480px;margin:80px auto;padding:0 20px">${body}`;
const keep = (values: Record<string, string>) => {
  if (!toVercel) return appendFileSync(".env", `\n${Object.entries(values).map(([k, v]) => `${k}="${v}"`).join("\n")}\n`);
  for (const [k, v] of Object.entries(values)) {
    const r = spawnSync("vercel", ["env", "add", k, "production", "--sensitive", "--force", "--yes"], { input: v, shell: true, stdio: ["pipe", "ignore", "ignore"] });
    if (r.status !== 0) throw new Error(`Vercel didn't take ${k}. Check that you're signed in there, then reload this page to try again.`);
  }
};

// GitHub hands the keys over once, so they are kept here until they are saved.
let made: Record<string, string> | null = null;
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", here), send = (body: string, status = 200) => { res.writeHead(status, { "content-type": "text/html; charset=utf-8" }); res.end(page(body)); };
  if (url.pathname === "/") return send(`<h1>Make the GitHub App</h1><p>GitHub shows it filled in. Press Create there, and you come back here.</p><form method="post" action="https://github.com/settings/apps/new?state=${state}"><input type="hidden" name="manifest" value="${esc(JSON.stringify(manifestFor(site, `${here}/done`)))}"><button style="font:inherit;padding:10px 16px">Continue on GitHub</button></form>`);
  if (url.pathname !== "/done") return send("Nothing here.", 404);
  if (url.searchParams.get("state") !== state) return send("This didn't come from the page that was opened. Start again.", 400);
  try {
    if (!made) {
      const r = await fetch(`https://api.github.com/app-manifests/${encodeURIComponent(url.searchParams.get("code") ?? "")}/conversions`, { method: "POST", headers: { accept: "application/vnd.github+json" } });
      if (!r.ok) throw new Error("GitHub didn't hand over the App. Start again.");
      made = namesFrom(await r.json());
    }
    keep(made);
    send(`<h1>Done</h1><p>The keys are in ${toVercel ? "Vercel. Deploy once more to use them" : ".env. Restart WePosted to use them"}. You can close this page.</p>`);
    console.log("Done.");
    setTimeout(() => process.exit(0), 500);
  } catch (e) { send(`<h1>That didn't work</h1><p>${esc((e as Error).message)}</p>`, 500); console.error((e as Error).message); }
});
server.listen(PORT, "127.0.0.1", () => console.log(`Open ${here} in your browser.`));
