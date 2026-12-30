"use client";
import { useState } from "react";
import { api } from "../api";
import { Dialog, useAction } from "../feedback";
import type { Media } from "../types";

export type Shape = "square" | "wide" | "tall";
const SHAPES: [Shape, string][] = [["square", "Square"], ["wide", "Wide"], ["tall", "Tall"]];
const LOOKS = [["illustration", "Illustration"], ["photo", "Photo"], ["simple", "Simple shapes"]] as const;
type Asked = { about: string; change: string; look: string; shape: Shape };
type Made = Pick<Media, "id" | "url" | "alt" | "width" | "height">;

/**
 * Make a picture, look at it, and change it until it fits. Nothing is attached before they pick one.
 * `text` is what the picture goes with. With it, the description can stay empty.
 */
export function MakePicture<M extends Made = Media>({ text = "", shape: fits = "square", fixed, make = (i) => api<M>("POST", "/media/draw", { ...i, text }), use = "Use it", onUse, onClose }: { text?: string; shape?: Shape; /** The shape can't be chosen here. */ fixed?: boolean; make?: (i: Asked) => Promise<M>; use?: string; onUse: (m: M) => void; onClose: () => void }) {
  const [about, setAbout] = useState("");
  const [change, setChange] = useState("");
  const [look, setLook] = useState<string>("illustration");
  const [shape, setShape] = useState(fits);
  const [made, setMade] = useState<M[]>([]);
  const [at, setAt] = useState(0);
  const { busy, run } = useAction();
  const now = made[at], fromText = text.trim().length > 2;
  const go = (i: { about: string; change: string }) => run("make", async () => {
    const m = await make({ ...i, look, shape });
    setAt(made.length);
    setMade([...made, m]);
    setChange("");
  });
  return (
    <Dialog title="Make a picture" onClose={onClose}>
      <form className="section" onSubmit={(e) => { e.preventDefault(); if (busy) return; if (now) go({ about: now.alt, change: change.trim() }); else go({ about: about.trim(), change: "" }); }}>
        {now ? <>
          <img key={now.id} className="made" src={now.url} alt={now.alt} width={now.width ?? undefined} height={now.height ?? undefined} />
          {made.length > 1 && <div className="thumbs" role="group" aria-label="Pictures made so far">{made.map((m, i) => <button key={m.id} type="button" className="thumb" aria-pressed={i === at} aria-label={`Picture ${i + 1}`} onClick={() => setAt(i)}><img src={m.url} alt="" /></button>)}</div>}
          <div className="field"><label htmlFor="change">What should be different?</label><input id="change" maxLength={300} value={change} placeholder="Make it evening" onChange={(e) => setChange(e.target.value)} /></div>
        </> : <div className="field"><label htmlFor="draw">What should it show?</label><textarea id="draw" autoFocus required={!fromText} minLength={fromText ? undefined : 3} maxLength={500} value={about} placeholder={fromText ? "Leave this empty to get a picture that fits your text" : "A baker writing the week's shifts on a chalkboard"} onChange={(e) => setAbout(e.target.value)} /></div>}
        <div className="actions">
          <div className="seg" role="group" aria-label="Look">{LOOKS.map(([id, name]) => <button key={id} type="button" aria-pressed={look === id} onClick={() => setLook(id)}>{name}</button>)}</div>
          {!fixed && <div className="seg" role="group" aria-label="Shape">{SHAPES.map(([id, name]) => <button key={id} type="button" aria-pressed={shape === id} onClick={() => setShape(id)}>{name}</button>)}</div>}
        </div>
        <p className="meta">Made by AI, without words in it. Each one counts as a picture and stays in your files.{look === "photo" && " Some networks ask you to say when a photo is made by AI."}</p>
        <div className="foot"><button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className={now ? "btn" : "btn primary"} disabled={!!busy || (!now && !fromText && about.trim().length < 3)}>{busy ? "Making it… up to a minute" : now ? "Make another" : "Make it"}</button>
          {now && <button type="button" className="btn primary" disabled={!!busy} onClick={() => onUse(now)}>{use}</button>}</div>
      </form>
    </Dialog>
  );
}
