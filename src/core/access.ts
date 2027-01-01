import { SITE } from "./site-address";

/** Whether this is the WePosted we host ourselves. */
export const hosted = () => (process.env.WEPOSTED_URL ?? "").replace(/\/+$/, "") === SITE;
/** Who WEPOSTED_ALLOWED_EMAILS lists: addresses or whole domains (@example.com). */
const listed = (name: string) => (process.env[name] ?? "").toLowerCase().split(/[\s,;]+/).filter(Boolean);

/**
 * Whether anyone may sign in. An empty list opens a server to everyone. On weposted.app that also takes live payments:
 * without them nobody has a limit, so strangers could use up the AI money.
 */
export const openToAll = () => !listed("WEPOSTED_ALLOWED_EMAILS").length && (!hosted() || Boolean(process.env.DODO_PAYMENTS_API_KEY && process.env.DODO_PAYMENTS_MODE === "live"));

/** The WePosted we host, while its owner adds people by hand. Pages that mention it stop doing so once it opens. */
export const byHand = () => hosted() && !openToAll();

/**
 * The one person who can sign in with a password, for people who run their own copy and don't want to set up Google first.
 * Null without both settings, with a short password, and always on weposted.app.
 */
export function owner(): { email: string; password: string } | null {
  const email = process.env.WEPOSTED_OWNER_EMAIL?.trim().toLowerCase(), password = process.env.WEPOSTED_OWNER_PASSWORD ?? "";
  return !hosted() && email?.includes("@") && password.length >= 12 ? { email, password } : null;
}

/** Whether this email may use this server. */
export function mayUse(email: string | null | undefined): boolean {
  if (openToAll()) return true;
  const who = email?.trim().toLowerCase();
  if (who && who === owner()?.email) return true;
  // The owner of a server that charges is on the second list, so emptying the first can't lock them out.
  return Boolean(who) && [...listed("WEPOSTED_ALLOWED_EMAILS"), ...listed("WEPOSTED_UNLIMITED_EMAILS")].some((a) => (a.startsWith("@") ? who!.slice(who!.lastIndexOf("@")) === a : who === a));
}

/** Whether this is the one person who writes the blog: FOUNDER_EMAIL, set on the server only. Without it, nobody is. Has nothing to do with anyone's role in a brand. */
export function isFounder(email: string | null | undefined): boolean {
  const founder = process.env.FOUNDER_EMAIL?.trim().toLowerCase();
  return Boolean(founder) && email?.trim().toLowerCase() === founder;
}

/** Whether this person runs the server, and so may see how it is doing (/status). */
export const runsServer = (email: string | null | undefined): boolean => isFounder(email) || (Boolean(email) && email!.trim().toLowerCase() === owner()?.email);

/** Google must have confirmed the address, so nobody can sign in as someone else by typing theirs. The owner's password was checked before this. */
export const maySignIn = (provider: string | undefined, email: string | null | undefined, confirmed: unknown) => provider === "dev" || (provider === "owner" && Boolean(email) && email === owner()?.email) || (confirmed === true && mayUse(email));
