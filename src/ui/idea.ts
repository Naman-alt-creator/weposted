/** The landing page sends what someone typed as `#idea=…`. It waits in this tab while they sign in and set up. */
const KEY = "weposted:idea";

export function keepIdea() {
  if (!location.hash.startsWith("#idea=")) return;
  try {
    sessionStorage.setItem(KEY, decodeURIComponent(location.hash.slice(6)).slice(0, 20000));
  } catch { /* a malformed link or blocked storage: start with an empty box */ }
  history.replaceState(history.state, "", location.pathname + location.search);
}

export function takeIdea(): string | null {
  keepIdea();
  try {
    const idea = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return idea;
  } catch { return null; }
}
