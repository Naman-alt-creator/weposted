/** Whether this email may use this server. WEPOSTED_ALLOWED_EMAILS lists addresses or whole domains (@example.com); empty lets everyone in. */
export function mayUse(email: string | null | undefined): boolean {
  const allowed = (process.env.WEPOSTED_ALLOWED_EMAILS ?? "").toLowerCase().split(/[\s,;]+/).filter(Boolean);
  if (!allowed.length) return true;
  const who = email?.trim().toLowerCase();
  return Boolean(who) && allowed.some((a) => (a.startsWith("@") ? who!.slice(who!.lastIndexOf("@")) === a : who === a));
}

/** Whether this is the one person who writes the blog: FOUNDER_EMAIL, set on the server only. Without it, nobody is. Has nothing to do with anyone's role in a brand. */
export function isFounder(email: string | null | undefined): boolean {
  const founder = process.env.FOUNDER_EMAIL?.trim().toLowerCase();
  return Boolean(founder) && email?.trim().toLowerCase() === founder;
}

/** Google must have confirmed the address, so nobody can sign in as someone else by typing theirs. */
export const maySignIn = (provider: string | undefined, email: string | null | undefined, confirmed: unknown) => provider === "dev" || (confirmed === true && mayUse(email));
