// The repository a brand's website is made from: connecting it, reading its files, and opening a pull request.
// It only ever adds a branch of its own and a pull request. Nothing here can change the main branch or merge.
import { createHash, createSign } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { CodeRepo } from "@/db/schema";
import { call } from "@/platforms/http";
import { begin } from "./auto";
import { decrypt, encrypt, token } from "./crypto";
import { AppError, PlatformError } from "./errors";
import { hostOf } from "./links";
import { baseUrl } from "./media";

const { codeLinks: links, codeFixes: fixes, releaseWatches: watches, oauthStates: states } = schema;
const platform = "GitHub", KIND = "github-code";
const API = () => process.env.GITHUB_API_URL || "https://api.github.com", WEB = "https://github.com";
const HEADERS = { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" };
/** What a key needs, and the most a GitHub App's key is asked for. */
const NEEDS = { contents: "write", pull_requests: "write" } as const;
export const REPO = /^[\w.-]{1,100}\/[\w.-]{1,100}$/;

type App = { id: string; slug: string; clientId: string; clientSecret: string; key: string };
/** This server's own GitHub App. Without one, people paste a key made for a single repository. */
export function githubApp(): App | null {
  const e = process.env;
  const key = e.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, "\n");
  return e.GITHUB_APP_ID && e.GITHUB_APP_SLUG && e.GITHUB_APP_CLIENT_ID && e.GITHUB_APP_CLIENT_SECRET && key
    ? { id: e.GITHUB_APP_ID, slug: e.GITHUB_APP_SLUG, clientId: e.GITHUB_APP_CLIENT_ID, clientSecret: e.GITHUB_APP_CLIENT_SECRET, key } : null;
}
/** GitHub's own page for making a key, filled in as far as it allows. */
export const keyPage = () => `${WEB}/settings/personal-access-tokens/new?${new URLSearchParams({ name: "WePosted", description: "Lets WePosted open pull requests on one repository.", expires_in: "90", ...NEEDS })}`;

const git = async <T>(key: string, path: string, o: { method?: string; json?: unknown } = {}) => (await call<T>(`${API()}${path}`, { platform, token: key, headers: HEADERS, timeoutMs: 20_000, ...o })).data;
type Repo = { full_name: string; default_branch: string; private: boolean; archived?: boolean; homepage?: string | null; permissions?: { push?: boolean } };

type Link = typeof links.$inferSelect;
export const linkOf = async (workspaceId: string): Promise<Link | undefined> => (await (await getDb()).select().from(links).where(eq(links.workspaceId, workspaceId)))[0];
const save = async (workspaceId: string, set: Omit<typeof links.$inferInsert, "workspaceId">) => {
  const values = { ...set, updatedAt: new Date() };
  await (await getDb()).insert(links).values({ workspaceId, ...values }).onConflictDoUpdate({ target: links.workspaceId, set: values });
  if (set.repo) {
    await begin(workspaceId, "code"); // it looks for something to fix every day from now on
    // Releases become posts too, on a plan that has it. They may come from another repository, which is picked on the same page.
    await (await getDb()).insert(watches).values({ workspaceId, repo: set.repo }).onConflictDoNothing();
  }
};
/** Pull requests in a repository that is no longer connected can't be looked at any more. */
const leave = async (workspaceId: string) => { await (await getDb()).update(fixes).set({ status: "left" }).where(and(eq(fixes.workspaceId, workspaceId), eq(fixes.status, "open"))); };

// ---------- Connecting with a key for one repository ----------
export async function connectKey(workspaceId: string, i: { repo: string; key: string }) {
  const repo = i.repo.trim().replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/(\.git)?\/*$/, "").split("/").slice(0, 2).join("/");
  if (!REPO.test(repo)) throw new AppError("invalid", "Write the repository as it is on GitHub, such as yourname/website.");
  const r = await git<Repo>(i.key.trim(), `/repos/${repo}`).catch((e) => {
    if (e instanceof PlatformError && (e.kind === "auth" || e.kind === "invalid")) throw new AppError("invalid", e.kind === "auth" ? "GitHub didn't accept that key. Copy it again, or make a new one." : `That key can't see ${repo}. Pick this repository when you make the key.`);
    throw e;
  });
  if (!r.permissions?.push) throw new AppError("invalid", `Your GitHub account can't make changes in ${r.full_name}.`);
  if (r.archived) throw new AppError("invalid", `${r.full_name} is archived, so GitHub doesn't let anyone change it.`);
  const old = await linkOf(workspaceId);
  if (old && old.repo !== r.full_name) await leave(workspaceId);
  await save(workspaceId, { kind: "key", accessToken: encrypt(i.key.trim()), repos: [{ name: r.full_name }], repo: r.full_name, branch: r.default_branch, public: !r.private, status: "active" });
}

// ---------- Connecting with this server's GitHub App ----------
const callback = () => `${baseUrl()}/api/github/callback`;
export async function startGithub(workspaceId: string, userId: string) {
  const app = githubApp();
  if (!app) throw new AppError("unavailable", "This server has no GitHub App. Use a key for one repository instead.");
  const db = await getDb(), state = token(), verifier = token(48);
  await db.delete(states).where(lt(states.expiresAt, new Date()));
  await db.insert(states).values({ state, workspaceId, userId, platform: KIND, data: encrypt(verifier), expiresAt: new Date(Date.now() + 60 * 60_000) });
  return { url: `${WEB}/login/oauth/authorize?${new URLSearchParams({ client_id: app.clientId, redirect_uri: callback(), state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" })}` };
}
/** Where someone picks the repositories WePosted may open pull requests in. GitHub brings them back to /api/github/setup. */
export const installPage = (app: App) => `${WEB}/apps/${encodeURIComponent(app.slug)}/installations/new`;

/**
 * The same signed-in person must come back, and each sign-in works once. Which repositories they may use is asked of GitHub with
 * their own sign-in, never taken from the address they came back on. That sign-in is not kept.
 */
export async function finishGithub(userId: string, state: string, code: string, site: (workspaceId: string) => Promise<string>): Promise<{ install: string } | { choose: boolean }> {
  const app = githubApp();
  const [saved] = await (await getDb()).delete(states).where(and(eq(states.state, state), eq(states.userId, userId), eq(states.platform, KIND), gt(states.expiresAt, new Date()))).returning();
  if (!app || !saved) throw new AppError("invalid", "This connection link has expired. Start again.");
  const { data: t } = await call<{ access_token?: string; error_description?: string }>(`${WEB}/login/oauth/access_token`, { platform, form: { client_id: app.clientId, client_secret: app.clientSecret, code, redirect_uri: callback(), code_verifier: decrypt(saved.data) } });
  if (!t.access_token) throw new AppError("invalid", "GitHub didn't finish the sign-in. Start it again.");
  const { installations = [] } = await git<{ installations?: { id: number }[] }>(t.access_token, "/user/installations?per_page=30");
  const lists = await Promise.all(installations.map(async ({ id }) => (await git<{ repositories?: Repo[] }>(t.access_token!, `/user/installations/${id}/repositories?per_page=100`)).repositories?.map((r) => ({ ...r, installation: id })) ?? []));
  const open = lists.flat().filter((r) => r.permissions?.push && !r.archived);
  if (!open.length) return { install: installPage(app) };
  const old = await linkOf(saved.workspaceId), host = hostOf(await site(saved.workspaceId)).replace(/^www\./, "");
  const mine = open.find((r) => r.full_name === old?.repo) ?? (host ? open.find((r) => r.homepage && hostOf(r.homepage).replace(/^www\./, "") === host) : undefined) ?? (open.length === 1 ? open[0] : undefined);
  if (old?.repo && old.repo !== mine?.full_name) await leave(saved.workspaceId);
  await save(saved.workspaceId, { kind: "app", accessToken: null, repos: open.map((r): CodeRepo => ({ name: r.full_name, installation: r.installation })), repo: mine?.full_name ?? "", branch: mine?.default_branch ?? "", public: mine ? !mine.private : false, status: "active" });
  return { choose: !mine };
}

const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
export function appJwt(app: Pick<App, "id" | "key">, now = Date.now()): string {
  const at = Math.floor(now / 1000);
  const body = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iat: at - 60, exp: at + 540, iss: app.id })}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(app.key, "base64url")}`;
}
/** A key that works. The App's lasts an hour and opens this one repository only. */
async function keyFor(l: Link, repo = l.repo): Promise<string> {
  if (l.kind === "key") { if (!l.accessToken) throw new AppError("conflict", "Connect GitHub again."); return decrypt(l.accessToken); }
  const app = githubApp(), installation = l.repos.find((r) => r.name === repo)?.installation;
  if (!app || !installation) throw new AppError("conflict", "Connect GitHub again.");
  return (await git<{ token: string }>(appJwt(app), `/app/installations/${installation}/access_tokens`, { json: { repositories: [repo.split("/")[1]], permissions: NEEDS } })).token;
}

export async function chooseRepo(workspaceId: string, repo: string) {
  const l = await linkOf(workspaceId);
  if (!l) throw new AppError("conflict", "Connect GitHub first.");
  if (!l.repos.some((r) => r.name === repo)) throw new AppError("invalid", "That repository isn't among the ones you allowed.");
  const r = await withKey(l, repo, (key) => git<Repo>(key, `/repos/${repo}`));
  if (l.repo && l.repo !== r.full_name) await leave(workspaceId);
  await save(workspaceId, { kind: l.kind, repo: r.full_name, branch: r.default_branch, public: !r.private, status: "active" });
}
export async function disconnectCode(workspaceId: string) {
  await leave(workspaceId);
  await (await getDb()).delete(watches).where(eq(watches.workspaceId, workspaceId));
  await (await getDb()).delete(links).where(eq(links.workspaceId, workspaceId));
}

/** Do something in the connected repository, and say in plain words when GitHub refuses. */
async function withKey<T>(l: Link, repo: string, run: (key: string) => Promise<T>): Promise<T> {
  if (l.status === "expired") throw new AppError("conflict", "GitHub no longer accepts the connection. Connect it again.");
  try { return await run(await keyFor(l, repo)); } catch (e) {
    if (!(e instanceof PlatformError)) throw e;
    if (e.kind === "auth") {
      await (await getDb()).update(links).set({ status: "expired" }).where(eq(links.workspaceId, l.workspaceId));
      throw new AppError("conflict", "GitHub no longer accepts the connection. Connect it again.");
    }
    if (/not accessible|permission/i.test(e.message)) throw new AppError("forbidden", "GitHub doesn't let WePosted do this. The key needs Contents and Pull requests, both set to read and write.");
    if (/not found/i.test(e.message)) throw new AppError("not_found", `GitHub can't find ${repo}. It may have been moved, or WePosted may no longer be allowed in.`);
    throw e;
  }
}
const active = async (workspaceId: string) => { const l = await linkOf(workspaceId); if (!l?.repo) throw new AppError("conflict", l ? "Pick a repository first." : "Connect GitHub first."); return l; };

// ---------- Reading ----------
export type Entry = { path: string; sha: string; mode: string; size: number };
export type Snapshot = { repo: string; branch: string; commit: string; tree: string; files: Entry[]; read: (list: Entry[]) => Promise<{ path: string; text: string }[]> };
/** The repository as it is right now. Everything after this works from the same commit. */
export async function openRepo(workspaceId: string): Promise<Snapshot> {
  const l = await active(workspaceId);
  return withKey(l, l.repo, async (key) => {
    const at = `/repos/${l.repo}`;
    const { object } = await git<{ object: { sha: string } }>(key, `${at}/git/ref/heads/${l.branch.split("/").map(encodeURIComponent).join("/")}`);
    const { tree } = await git<{ tree: { sha: string } }>(key, `${at}/git/commits/${object.sha}`);
    const all = await git<{ tree: { path: string; mode: string; type: string; sha: string; size?: number }[] }>(key, `${at}/git/trees/${tree.sha}?recursive=1`);
    const files = all.tree.filter((f) => f.type === "blob" && (f.mode === "100644" || f.mode === "100755")).map((f) => ({ path: f.path, sha: f.sha, mode: f.mode, size: f.size ?? 0 }));
    return {
      repo: l.repo, branch: l.branch, commit: object.sha, tree: tree.sha, files,
      read: (list) => Promise.all(list.map(async (f) => ({ path: f.path, text: Buffer.from((await git<{ content: string }>(key, `${at}/git/blobs/${f.sha}`)).content, "base64").toString("utf8") }))),
    };
  });
}

export type Release = { tag: string; name: string; notes: string; url: string; at: Date };
/** The latest finished releases of one of the allowed repositories. */
export async function releasesIn(workspaceId: string, repo: string): Promise<Release[]> {
  const l = await linkOf(workspaceId);
  if (!l?.repos.some((r) => r.name === repo)) throw new AppError("conflict", "WePosted can't see that repository any more. Pick another one.");
  const list = await withKey(l, repo, (key) => git<{ tag_name: string; name: string | null; body: string | null; html_url: string; draft: boolean; prerelease: boolean; published_at: string | null }[]>(key, `/repos/${repo}/releases?per_page=10`));
  return list.filter((x) => !x.draft && !x.prerelease && x.published_at).map((x) => ({ tag: x.tag_name, name: x.name ?? "", notes: x.body ?? "", url: x.html_url, at: new Date(x.published_at!) }));
}

// ---------- Proposing ----------
/** One commit on a new branch, and a pull request for it. When GitHub refuses the pull request, the branch goes again. */
export async function openPull(workspaceId: string, s: Snapshot, o: { files: { path: string; text: string | Buffer }[]; title: string; body: string; /** What the branch is named after. */ branch?: string }): Promise<{ number: number; url: string }> {
  const l = await active(workspaceId);
  if (l.repo !== s.repo) throw new AppError("conflict", "The repository changed in the meantime. Start again.");
  return withKey(l, s.repo, async (key) => {
    const at = `/repos/${s.repo}`, branch = `weposted/${o.branch ?? "site-fixes"}-${new Date().toISOString().slice(0, 10)}-${token(4).replace(/[^a-z0-9]/gi, "").toLowerCase() || "a"}`;
    const mode = (path: string) => s.files.find((f) => f.path === path)?.mode ?? "100644";
    const parts = await Promise.all(o.files.map(async (f) => ({
      path: f.path, mode: mode(f.path), type: "blob",
      ...(typeof f.text === "string" ? { content: f.text } : { sha: (await git<{ sha: string }>(key, `${at}/git/blobs`, { json: { content: f.text.toString("base64"), encoding: "base64" } })).sha }),
    })));
    const tree = await git<{ sha: string }>(key, `${at}/git/trees`, { json: { base_tree: s.tree, tree: parts } });
    const commit = await git<{ sha: string }>(key, `${at}/git/commits`, { json: { message: o.title, tree: tree.sha, parents: [s.commit] } });
    await git(key, `${at}/git/refs`, { json: { ref: `refs/heads/${branch}`, sha: commit.sha } });
    try {
      const p = await git<{ number: number; html_url: string }>(key, `${at}/pulls`, { json: { title: o.title, body: o.body, head: branch, base: s.branch } });
      return { number: p.number, url: p.html_url };
    } catch (e) {
      await git(key, `${at}/git/refs/heads/${branch}`, { method: "DELETE" }).catch(() => {});
      throw e;
    }
  });
}
/** Whether the person merged it, closed it, or hasn't decided. */
export async function pullState(workspaceId: string, repo: string, number: number): Promise<"open" | "merged" | "closed"> {
  const l = await active(workspaceId);
  const p = await withKey(l, repo, (key) => git<{ state: string; merged_at: string | null }>(key, `/repos/${repo}/pulls/${number}`));
  return p.merged_at ? "merged" : p.state === "open" ? "open" : "closed";
}
