/** Whether this email may use this server. WEPOSTED_ALLOWED_EMAILS lists addresses or whole domains (@example.com); empty lets everyone in. */
export function mayUse(email: string | null | undefined): boolean {
  const allowed = (process.env.WEPOSTED_ALLOWED_EMAILS ?? "").toLowerCase().split(/[\s,;]+/).filter(Boolean);
  if (!allowed.length) return true;
  const who = email?.trim().toLowerCase();
  return Boolean(who) && allowed.some((a) => (a.startsWith("@") ? who!.slice(who!.lastIndexOf("@")) === a : who === a));
}
