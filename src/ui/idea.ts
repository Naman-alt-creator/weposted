/**
 * The landing page sends what someone typed as `#idea=…`, or what they pasted about themselves as `#link=…`.
 * It waits in this tab while they sign in and set up.
 */
const key = (kind: string) => `weposted:${kind}`;

export function keepIdea() {
  const [, kind, value] = location.hash.match(/^#(idea|link)=(.*)$/s) ?? [];
  if (!kind) return;
  try {
    sessionStorage.setItem(key(kind), decodeURIComponent(value).slice(0, kind === "link" ? 4000 : 20000));
  } catch { /* a malformed link or blocked storage: start with an empty box */ }
  history.replaceState(history.state, "", location.pathname + location.search);
}

function take(kind: "idea" | "link"): string | null {
  keepIdea();
  try {
    const value = sessionStorage.getItem(key(kind));
    sessionStorage.removeItem(key(kind));
    return value;
  } catch { return null; }
}
const has = (kind: "idea" | "link") => { keepIdea(); try { return !!sessionStorage.getItem(key(kind)); } catch { return false; } };
export const hasIdea = () => has("idea");
export const hasLink = () => has("link");
export const takeIdea = () => take("idea");
export const takeLink = () => take("link");
