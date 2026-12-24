#!/usr/bin/env node
// WePosted command line. Commands aren't listed here: they come from the server's operation list, so anything
// added to the server is available straight away without updating the CLI.
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { openAsBlob } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { createInterface as readLines } from "node:readline";

const CONFIG = process.env.WEPOSTED_CONFIG || path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), ".config"), "weposted", "config.json");
const SUPPORTED = 1;

class Problem extends Error {}
const fail = (message) => { throw new Problem(message); };
const kebab = (s) => s.replace(/_/g, "-").replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const interactive = () => Boolean(process.stdin.isTTY && process.stderr.isTTY);

async function config() {
  let saved = {};
  try { saved = JSON.parse(await readFile(CONFIG, "utf8")); } catch (e) { if (e.code !== "ENOENT") fail(`Could not read ${CONFIG}: ${e.message}`); }
  const url = (process.env.WEPOSTED_URL || saved.url || "http://localhost:3000").replace(/\/+$/, "");
  // A saved key belongs to the server it was saved for and is never sent to another one.
  const key = process.env.WEPOSTED_API_KEY || (saved.url === url ? saved.key : undefined);
  return { url: checkServer(url), key };
}

function checkServer(url) {
  let u;
  try { u = new URL(url); } catch { fail(`"${url}" is not a web address.`); }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && (local || process.env.WEPOSTED_ALLOW_HTTP === "true"))) {
    fail("Use an https address, so your key can't be read on the way. For a private network, set WEPOSTED_ALLOW_HTTP=true.");
  }
  return url;
}

async function request(c, method, route, { body, form } = {}) {
  let res;
  try {
    res = await fetch(`${c.url}/api/v1${route}`, {
      method, redirect: "error",
      headers: { ...(c.key ? { authorization: `Bearer ${c.key}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      body: form ?? (body ? JSON.stringify(body) : undefined),
    });
  } catch (e) {
    fail(`Can't reach ${c.url} (${e.cause?.code ?? e.message}). Is WePosted running?`);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) fail(res.status === 401 && !c.key ? 'Not signed in. Run "weposted login" first.' : (data?.error?.message ?? `${c.url} answered ${res.status}.`));
  if (data === null) fail(`${c.url} doesn't look like a WePosted server.`);
  return data;
}

async function operations(c) {
  const m = await request(c, "GET", "/operations");
  if (!Array.isArray(m.operations)) fail(`${c.url} doesn't look like a WePosted server.`);
  if (m.version > SUPPORTED) fail("This server is newer than your CLI. Update the CLI.");
  return m.operations.filter((o) => o.scope !== "account"); // those need a signed-in person
}

const placeholders = (o) => [...o.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
const command = (o) => o.name.split(".").map(kebab).join(" ");

/** Read a flag's text as the type the server expects. */
function convert(prop, schema, raw) {
  const type = schema.type ?? (schema.anyOf ?? []).map((s) => s.type).find((t) => t && t !== "null");
  const parse = () => { try { return JSON.parse(raw); } catch { fail(`--${kebab(prop)} needs JSON.`); } };
  if (type === "integer" || type === "number") return Number.isNaN(Number(raw)) || raw === "" ? fail(`--${kebab(prop)} needs a number.`) : Number(raw);
  if (type === "boolean") return raw === "true" ? true : raw === "false" ? false : fail(`--${kebab(prop)} is either true or false.`);
  if (type === "object") return parse();
  if (type === "array") {
    if (raw.trim().startsWith("[")) return parse();
    // IDs and names can be separated by commas. Free text can't, so repeat the flag for those.
    return ["ids", "versionIds", "mediaIds", "platforms"].includes(prop) ? raw.split(",").map((x) => x.trim()).filter(Boolean) : [raw];
  }
  return raw;
}

async function stdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
}
const readText = async (file) => (file === "-" ? stdin() : readFile(file, "utf8").catch((e) => fail(`Could not read ${file}: ${e.message}`)));

async function parseInput(o, args) {
  const props = o.input.properties ?? {};
  const names = Object.fromEntries(Object.keys(props).map((p) => [kebab(p), p]));
  const input = {};
  const words = placeholders(o);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith("--")) {
      const next = words.find((w) => !(w in input));
      if (!next) fail(`Unexpected "${a}". Put texts with spaces in quotes.`);
      input[next] = a;
      continue;
    }
    const eq = a.indexOf("=");
    const flag = a.slice(2, eq > 0 ? eq : undefined);
    const inline = eq > 0 ? a.slice(eq + 1) : undefined;
    const value = () => inline ?? (i + 1 < args.length ? args[++i] : fail(`--${flag} needs a value.`));
    if (flag === "input") {
      try { Object.assign(input, JSON.parse(await readText(value()))); } catch (e) { fail(e instanceof Problem ? e.message : "--input needs a file with a JSON object."); }
      continue;
    }
    const fromFile = !names[flag] && flag.endsWith("-file") && names[flag.slice(0, -5)];
    const prop = names[flag] ?? fromFile;
    if (!prop) fail(`Unknown option --${flag}. Try: weposted ${command(o)} --help`);
    if (fromFile) input[prop] = convert(prop, props[prop], (await readText(value())).replace(/\r?\n$/, ""));
    else if (props[prop].type === "boolean" && inline === undefined && !["true", "false"].includes(args[i + 1])) input[prop] = true;
    else {
      const v = convert(prop, props[prop], value());
      input[prop] = Array.isArray(v) && Array.isArray(input[prop]) ? [...input[prop], ...v] : v;
    }
  }
  const missing = [...new Set([...words, ...(o.input.required ?? [])])].filter((p) => input[p] === undefined);
  if (missing.length) fail(`Missing ${missing.map((m) => (words.includes(m) ? `<${kebab(m)}>` : `--${kebab(m)}`)).join(", ")}. Try: weposted ${command(o)} --help`);
  return input;
}

async function confirmed(question) {
  if (!interactive()) fail("This needs your confirmation. Add --yes if you are sure.");
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const answer = await rl.question(`${question} [y/N] `);
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

/** Readable output. Control characters are removed so post text can't take over the terminal. */
function show(value, indent = "") {
  const clean = (v) => String(v).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");
  if (value === null || typeof value !== "object") return `${indent}${value === null ? "-" : clean(value).split("\n").join(`\n${indent}`)}`;
  if (Array.isArray(value)) return value.length ? value.map((v) => (v && typeof v === "object" ? show(v, indent) : show(v, `${indent}`))).join(value.some((v) => v && typeof v === "object") ? "\n\n" : "\n") : `${indent}(none)`;
  return Object.entries(value).map(([k, v]) => {
    const empty = v && typeof v === "object" && !Object.keys(v).length;
    if (empty) return `${indent}${clean(k)}: (none)`;
    return v && (typeof v === "object" || String(v).includes("\n")) ? `${indent}${clean(k)}:\n${show(v, `${indent}  `)}` : `${indent}${clean(k)}: ${show(v)}`;
  }).join("\n");
}
const print = (data, asJson) => console.log(asJson ? JSON.stringify(data, null, 2) : show(data));

function help(ops, group) {
  const list = group ? ops.filter((o) => kebab(o.name.split(".")[0]) === group) : ops;
  const usage = (o) => ["weposted", command(o), ...placeholders(o).map((p) => `<${kebab(p)}>`)].join(" ");
  const width = Math.max(...list.map((o) => usage(o).length)) + 2;
  return list.map((o) => `  ${usage(o).padEnd(width)}${o.summary.split(". ")[0].replace(/\.$/, "")}`).join("\n");
}

function helpFor(o) {
  const props = o.input.properties ?? {};
  const words = placeholders(o);
  const describe = (s) => {
    const t = s.enum ? s.enum.join(" | ") : (s.type ?? (s.anyOf ?? []).map((x) => x.type).filter((x) => x && x !== "null").join(" or "));
    return [t, s.description, s.default !== undefined && `default ${JSON.stringify(s.default)}`].filter(Boolean).join(". ");
  };
  const flags = Object.entries(props).filter(([k]) => !words.includes(k)).map(([k, s]) => `  --${kebab(k)}${(o.input.required ?? []).includes(k) ? " (required)" : ""}\n      ${describe(s)}`);
  return [
    `weposted ${command(o)}${words.map((w) => ` <${kebab(w)}>`).join("")}${flags.length ? " [options]" : ""}`, "", o.summary, "", ...(flags.length ? ["Options:", ...flags, ""] : []),
    "Add -file to a text option to read it from a file, as in --body-file post.md (- reads standard input).",
    "--input <file> takes all options as JSON. --json prints JSON.", ...(o.destructive || o.scope === "publish" ? ["--yes skips the confirmation."] : []),
  ].join("\n");
}

const GENERAL = `WePosted: create once, adapt for every platform, publish everywhere.

  weposted login                        Save a server address and API key
  weposted logout                       Forget them
  weposted media upload <file> [--alt]  Upload an image, video or PDF
  weposted mcp                          Run as an MCP server for desktop AI apps
  weposted <command> --help             Explain a command`;

async function login() {
  const saved = await config().catch(() => ({ url: "http://localhost:3000" }));
  let url = process.env.WEPOSTED_URL;
  let key = process.env.WEPOSTED_API_KEY;
  if (interactive()) {
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    url = (await rl.question(`WePosted address [${saved.url}]: `)).trim() || saved.url;
    // Hide the key while it is typed or pasted.
    process.stderr.write("API key: ");
    const write = rl._writeToOutput;
    rl._writeToOutput = () => {};
    key = (await rl.question("")).trim();
    rl._writeToOutput = write;
    rl.close();
    process.stderr.write("\n");
  } else {
    url ||= saved.url;
    key ||= (await stdin()).trim();
  }
  if (!key) fail("No API key given. Create one in WePosted, then try again.");
  const c = { url: checkServer(url.replace(/\/+$/, "")), key };
  const workspace = await request(c, "GET", "/workspace");
  await mkdir(path.dirname(CONFIG), { recursive: true, mode: 0o700 });
  await writeFile(CONFIG, JSON.stringify(c, null, 2), { mode: 0o600 });
  await chmod(CONFIG, 0o600);
  console.log(`Signed in to ${workspace.name}.`);
}

async function upload(args, asJson) {
  const at = args.findIndex((a) => a === "--alt" || a.startsWith("--alt="));
  let alt = "";
  if (at >= 0) alt = args[at].includes("=") ? args.splice(at, 1)[0].slice(6) : (args.splice(at, 2)[1] ?? fail("--alt needs a value."));
  if (args.length !== 1) fail("Usage: weposted media upload <file> [--alt \"description\"]");
  const c = await config();
  const file = await openAsBlob(args[0]).catch((e) => fail(`Could not read ${args[0]}: ${e.message}`));
  const name = path.basename(args[0]);
  if (file.size > 4_000_000) {
    // Some hosts limit request sizes, so the server may ask for the file to go straight to storage.
    const { url, ticket } = await request(c, "POST", "/media/uploads", { body: { bytes: file.size } });
    if (url) {
      const res = await fetch(url, { method: "PUT", body: file }).catch((e) => fail(`The upload didn't finish: ${e.cause?.code ?? e.message}`));
      if (!res.ok) fail(`The upload didn't finish: storage answered ${res.status}.`);
      return print(await request(c, "POST", "/media/uploads/finish", { body: { ticket, name, alt } }), asJson);
    }
  }
  const form = new FormData();
  form.set("file", file, name);
  form.set("alt", alt);
  print(await request(c, "POST", "/media", { form }), asJson);
}

/** Pass MCP messages between a desktop app (standard input and output) and the WePosted server. */
async function mcp() {
  const c = await config();
  if (!c.key) fail('Not signed in. Run "weposted login" first.');
  let version;
  const send = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
  const running = new Set();
  const forward = async (line) => {
    let message;
    try { message = JSON.parse(line); } catch { return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Not valid JSON" } }); }
    const asked = message.id !== undefined && message.method !== undefined;
    let answered = false;
    const pass = (m) => {
      if (m.id === message.id && (m.result || m.error)) { answered = true; if (message.method === "initialize") version = m.result?.protocolVersion; }
      send(m);
    };
    try {
      const v = message.params?._meta?.["io.modelcontextprotocol/protocolVersion"] ?? (message.method === "initialize" ? undefined : version);
      const name = message.params?.name ?? message.params?.uri;
      const res = await fetch(`${c.url}/api/mcp`, {
        method: "POST", redirect: "error", body: line,
        headers: {
          authorization: `Bearer ${c.key}`, "content-type": "application/json", accept: "application/json, text/event-stream",
          ...(message.method ? { "mcp-method": message.method } : {}), ...(typeof name === "string" && /^[\x20-\x7e]*$/.test(name) ? { "mcp-name": name } : {}), ...(v ? { "mcp-protocol-version": v } : {}),
        },
      });
      const text = await res.text();
      if ((res.headers.get("content-type") ?? "").includes("text/event-stream")) {
        for (const event of text.split(/\r?\n\r?\n/)) {
          const data = event.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
          if (data) pass(JSON.parse(data));
        }
      } else if (text) {
        const data = JSON.parse(text);
        if (data.jsonrpc) pass(data);
        else if (asked) throw new Error(data.error?.message ?? `The server answered ${res.status}`);
      }
      if (asked && !answered) throw new Error(`The server answered ${res.status} without a result`);
    } catch (e) {
      process.stderr.write(`weposted mcp: ${e.message}\n`);
      if (asked && !answered) send({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: `WePosted: ${e.message}` } });
    }
  };
  for await (const line of readLines({ input: process.stdin })) {
    if (!line.trim()) continue;
    const job = forward(line).finally(() => running.delete(job));
    running.add(job);
    // The protocol version has to be known before anything else is sent.
    if (line.includes('"initialize"')) await job;
  }
  await Promise.all(running);
}

async function main(argv) {
  const take = (flag) => { const i = argv.indexOf(flag); if (i >= 0) argv.splice(i, 1); return i >= 0; };
  const [group, action] = argv;
  if (group === "mcp") return mcp();
  if (group === "login") return login();
  if (group === "logout") { await writeFile(CONFIG, "{}", { mode: 0o600 }).catch(() => {}); return console.log("Signed out."); }
  const asJson = take("--json");
  const yes = take("--yes");
  const wantsHelp = take("--help") || take("-h");
  if (group === "media" && action === "upload" && !wantsHelp) return upload(argv.slice(2), asJson);

  const c = await config().catch((e) => { if (!group || wantsHelp) return null; throw e; });
  const ops = c && (await operations(c).catch((e) => { if (group && !wantsHelp) throw e; return null; }));
  if (!ops) return console.log(`${GENERAL}\n\nSign in to see every command your server offers.`);
  if (!group || group === "help" || group.startsWith("-")) return console.log(`${GENERAL}\n\nCommands:\n${help(ops)}`);
  const o = ops.find((x) => command(x) === `${group} ${action}`);
  if (!o) {
    const inGroup = ops.some((x) => kebab(x.name.split(".")[0]) === group);
    if (inGroup && (!action || wantsHelp)) return console.log(help(ops, group));
    fail(`There is no "${[group, action].filter(Boolean).join(" ")}" command. Run "weposted" to see them all.`);
  }
  if (wantsHelp) return console.log(helpFor(o));

  const input = await parseInput(o, argv.slice(2));
  if ((o.destructive || o.scope === "publish") && !yes) {
    if (!(await confirmed(`${o.summary.split(". ")[0].replace(/\.$/, "")}?`))) return console.log("Nothing was changed.");
  }
  const words = placeholders(o);
  const route = o.path.replace(/\{(\w+)\}/g, (_, p) => encodeURIComponent(input[p]));
  const rest = Object.fromEntries(Object.entries(input).filter(([k]) => !words.includes(k)));
  if (o.method === "GET" || o.method === "DELETE") {
    const q = new URLSearchParams(Object.entries(rest).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, String(x)]) : [[k, String(v)]])));
    return print(await request(c, o.method, `${route}${q.size ? `?${q}` : ""}`), asJson);
  }
  print(await request(c, o.method, route, { body: rest }), asJson);
}

main(process.argv.slice(2)).catch((e) => {
  console.error(e instanceof Problem ? e.message : e);
  process.exitCode = 1;
});
