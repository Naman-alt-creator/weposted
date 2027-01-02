// Reads a robots.txt the way crawlers do: the group that names a crawler wins over "*", and the longest matching rule decides.
type Rule = { allow: boolean; path: string; /** As it stands in the file. */ line: string };

function rulesFor(txt: string, agent: string): Rule[] {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let open = false; // still collecting the names at the top of a group
  for (const raw of txt.split(/\r?\n/)) {
    const [, key, value] = raw.replace(/^\uFEFF/, "").replace(/#.*$/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
    if (!key) continue;
    const k = key.toLowerCase();
    if (k === "user-agent") {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(value.toLowerCase());
      open = true;
    } else if (k === "allow" || k === "disallow") {
      open = false;
      if (value) groups.at(-1)?.rules.push({ allow: k === "allow", path: value, line: `${key}: ${value}` });
    }
  }
  const named = groups.filter((g) => g.agents.includes(agent.toLowerCase()));
  return (named.length ? named : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
}

/** "*" stands for anything and "$" for the end. Compared piece by piece, so a long pattern can't make it slow. */
function matches(pattern: string, path: string): boolean {
  const end = pattern.endsWith("$");
  const parts = (end ? pattern.slice(0, -1) : pattern).split("*");
  if (!path.startsWith(parts[0])) return false;
  let at = parts[0].length;
  for (const [i, part] of parts.slice(1).entries()) {
    const last = i === parts.length - 2;
    if (last && end) return path.length - part.length >= at && path.endsWith(part);
    const found = path.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return !end || at === path.length;
}

/** Whether a crawler may read a path, and the rule that says so. No rule means yes. */
export function decide(txt: string, agent: string, path = "/"): { allowed: boolean; rule: string | null } {
  let best: Rule | null = null;
  for (const r of rulesFor(txt, agent)) {
    if (!matches(r.path, path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return { allowed: best?.allow ?? true, rule: best?.line ?? null };
}
export const mayRead = (txt: string, agent: string, path = "/") => decide(txt, agent, path).allowed;

export const sitemapsIn = (txt: string) => [...txt.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]);
