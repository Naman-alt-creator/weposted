"use client";
import { useState } from "react";
import { api } from "../api";
import { useAction } from "../feedback";

type Idea = { title: string; angle: string; lines: string[]; prompt: string };

/** Post ideas from something the person shipped or finished. Picking one writes the post. */
export function Ideas({ hidden, onUse }: { hidden: boolean; onUse: (text: string) => void }) {
  const [source, setSource] = useState("");
  const [found, setFound] = useState<Idea[] | null>(null);
  const { busy, run } = useAction();
  const find = () => run("find", async () => setFound((await api<{ ideas: Idea[] }>("POST", "/ai/ideas", { source })).ideas));
  const write = (idea: Idea) => run(idea.title, async () => onUse((await api<{ body: string }>("POST", "/ai/generate", { prompt: idea.prompt })).body));
  // Kept while hidden, so clearing the post brings the other ideas back.
  if (hidden) return null;
  return (
    <div className="ideas">
      <form onSubmit={(e) => { e.preventDefault(); find(); }}>
        <label className="lead" htmlFor="shipped">What did you ship or finish?</label>
        <textarea id="shipped" autoFocus maxLength={20000} value={source} placeholder="Paste release notes or a few lines about your week. Or just a link to a changelog or public GitHub repo." onChange={(e) => setSource(e.target.value)} />
        <div><button className={found ? "btn" : "btn primary"} disabled={!!busy || source.trim().length < 3}>{busy === "find" ? "Reading…" : found ? "Look again" : "Find ideas"}</button></div>
      </form>
      <div aria-live="polite">
        {found && !found.length && <p className="muted">Nothing here stood out as a post. Add why you made the change, or who asked for it.</p>}
        {found && found.length > 0 && <><p className="lead">Each idea shows the lines it came from.</p><ul className="suggest">{found.map((idea) => (
          <li key={idea.title}>
            <h3>{idea.title}</h3>
            {idea.angle && <p>{idea.angle}</p>}
            {idea.lines.some((l) => l !== idea.title) && <blockquote className="meta">{idea.lines.map((l) => <p key={l}>{l}</p>)}</blockquote>}
            <div><button type="button" className="btn small" disabled={!!busy} onClick={() => write(idea)}>{busy === idea.title ? "Writing…" : "Write this post"}</button></div>
          </li>
        ))}</ul></>}
      </div>
    </div>
  );
}
