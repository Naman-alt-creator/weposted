"use client";
// Where a post is written. The page looks like the published post, and is turned into text (to-markdown.ts) after every change.
// The browser's own editing commands do the formatting. Boxes and pictures are changed in a small window, so their shape can't break.
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Dialog, useToast } from "@/ui/feedback";
import { Icon, type IconName } from "@/ui/icons";
import { Menu } from "@/ui/menu";
import s from "./blog.module.css";
import { Blocks, COLOURS, parse, type Colour } from "./markdown";
import { lineOf, paint, pasted, toMarkdown } from "./to-markdown";

type Style = "p" | "h2" | "h3" | "blockquote";
const STYLES: [Style, string][] = [["p", "Normal text"], ["h2", "Heading"], ["h3", "Subheading"], ["blockquote", "Quote"]];
const EMPTY = "<p><br></p>";

/** The text of a post as a page, made by the same code that shows it to readers. */
function toPage(md: string): HTMLElement {
  const box = document.createElement("div"), root = createRoot(box);
  flushSync(() => root.render(<Blocks blocks={parse(md)} />));
  const page = document.createElement("div");
  page.innerHTML = box.innerHTML;
  root.unmount();
  for (const el of page.querySelectorAll<HTMLElement>("[data-table]")) for (const a of ["tabindex", "role", "aria-label"]) el.removeAttribute(a);
  for (const el of page.querySelectorAll<HTMLElement>(":scope > aside, :scope > figure")) { el.contentEditable = "false"; el.tabIndex = 0; el.title = "Press to change"; }
  return page;
}
const elementAt = (n: Node | null) => (n?.nodeType === 1 ? (n as Element) : n?.parentElement ?? null);

type Asking = { what: "link"; href: string; words: string; picked: boolean; old: HTMLAnchorElement | null } | { what: "box"; title: string; lines: string; old: HTMLElement | null } | { what: "picture"; caption: string; old: HTMLElement };

export function RichText({ initial, onChange, onImage }: { initial: string; onChange: (md: string) => void; onImage: (file: File) => Promise<string | null> }) {
  const page = useRef<HTMLDivElement>(null), files = useRef<HTMLInputElement>(null);
  const spot = useRef<Range | null>(null); // where the cursor was, because the toolbar and windows take it away
  const painting = useRef(false); // while a highlight is half done
  const [at, setAt] = useState<{ style: Style; bold: boolean; italic: boolean; ul: boolean; ol: boolean; link: boolean; table: boolean }>({ style: "p", bold: false, italic: false, ul: false, ol: false, link: false, table: false });
  const [empty, setEmpty] = useState(!initial.trim());
  const [ask, setAsk] = useState<Asking | null>(null);
  const toast = useToast();
  const inPage = (n: Node | null) => Boolean(n && page.current?.contains(n));

  // Filled once. After that the page is the truth and React leaves it alone. Not during React's own work, because toPage uses React too.
  useEffect(() => {
    const t = setTimeout(() => { if (page.current) { page.current.innerHTML = toPage(initial).innerHTML || EMPTY; relabel(); } document.execCommand("defaultParagraphSeparator", false, "p"); document.execCommand("styleWithCSS", false, "false"); });
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const blank = () => Object.assign(document.createElement("p"), { innerHTML: "<br>" });
  /** contentEditable is lost when a page is copied as text. And nobody can type before or after a picture, a box or a table at the edge, so those get an empty paragraph, which isn't saved. */
  const relabel = () => {
    const root = page.current!, solid = "aside, figure, hr, [data-table]";
    for (const el of root.querySelectorAll<HTMLElement>("aside, figure")) { el.contentEditable = "false"; el.tabIndex = 0; el.title = "Press to change"; }
    if (root.firstElementChild?.matches(solid)) root.prepend(blank());
    if (root.lastElementChild?.matches(solid)) root.append(blank());
  };

  useEffect(() => {
    const look = () => {
      const sel = document.getSelection();
      if (!sel?.rangeCount || !inPage(sel.anchorNode)) return;
      spot.current = sel.getRangeAt(0).cloneRange();
      const el = elementAt(sel.anchorNode)!, block = el.closest("h2, h3, blockquote"), on = (c: string) => document.queryCommandState(c);
      const style = (block && inPage(block) ? block.tagName.toLowerCase() : "p") as Style;
      setAt({ style, bold: !/^h/.test(style) && on("bold"), italic: on("italic"), ul: on("insertUnorderedList"), ol: on("insertOrderedList"), link: Boolean(el.closest("a")), table: Boolean(el.closest("td, th")) });
    };
    document.addEventListener("selectionchange", look);
    return () => document.removeEventListener("selectionchange", look);
  }, []);

  function changed() {
    if (painting.current) return;
    const root = page.current!;
    if (!root.firstElementChild) root.innerHTML = EMPTY;
    // Joining two paragraphs makes the browser copy one's look into the other. No formatting here is ever a span, so those go.
    const spans = root.querySelectorAll<HTMLElement>("span[style], font");
    if (spans.length) {
      const sel = document.getSelection(), [n, o] = [sel?.anchorNode ?? null, sel?.anchorOffset ?? 0];
      spans.forEach((x) => x.replaceWith(...x.childNodes));
      if (n?.nodeType === 3 && inPage(n)) sel!.collapse(n, Math.min(o, n.textContent!.length));
    }
    const md = toMarkdown(root);
    setEmpty(!md.trim() && !root.querySelector("ul, ol, table, h2, h3, blockquote"));
    onChange(md);
  }
  /** Puts the cursor back where it was before a window or a menu took it. */
  function back() {
    page.current!.focus({ preventScroll: true });
    const sel = document.getSelection();
    if (sel && spot.current && inPage(spot.current.startContainer)) { sel.removeAllRanges(); sel.addRange(spot.current); }
    return sel?.rangeCount && inPage(sel.anchorNode) ? sel.getRangeAt(0) : null;
  }
  const run = (command: string, value?: string) => { back(); document.execCommand(command, false, value); changed(); };

  function setStyle(to: Style) {
    const range = back();
    if (!range) return;
    for (const c of ["insertUnorderedList", "insertOrderedList"]) if (document.queryCommandState(c)) document.execCommand(c); // a list can't hold a heading
    const quote = elementAt(document.getSelection()!.anchorNode)?.closest("blockquote");
    if (quote && inPage(quote)) { // the browser would put the new block inside the quote
      const el = document.createElement(to === "blockquote" ? "p" : to), [n, o] = [document.getSelection()!.anchorNode!, document.getSelection()!.anchorOffset];
      el.append(...quote.childNodes);
      quote.replaceWith(el);
      if (inPage(n)) document.getSelection()!.collapse(n, o);
      changed();
    } else run("formatBlock", `<${to}>`);
    setAt((x) => ({ ...x, style: to }));
  }

  /** Colours the chosen words, or the whole paragraph when none are chosen. Null takes the colour away. */
  function highlight(colour: Colour | null) {
    const range = back(), root = page.current!;
    if (!range) return;
    if (range.collapsed) { const block = elementAt(range.startContainer)?.closest("p, li, h2, h3, blockquote, td, th"); if (!block || !inPage(block)) return; range.selectNodeContents(block); }
    // Highlights become painted words for a moment, so the browser can split one when only a part of it changes.
    const swap = (from: Element, to: HTMLElement) => { to.append(...from.childNodes); from.replaceWith(to); return to; };
    const ends = [range.startContainer, range.endContainer], [so, eo] = [range.startOffset, range.endOffset], painted = (i: number) => { const x = document.createElement("span"); x.style.backgroundColor = paint(i); return x; };
    for (const m of root.querySelectorAll("mark")) { const x = swap(m, painted(Math.max(0, COLOURS.findIndex((c) => c === m.dataset.hl)))); ends.forEach((n, i) => { if (n === m) ends[i] = x; }); }
    document.getSelection()!.setBaseAndExtent(ends[0], so, ends[1], eo);
    painting.current = true;
    document.execCommand("styleWithCSS", false, "true");
    document.execCommand("hiliteColor", false, paint(colour ? COLOURS.indexOf(colour) : COLOURS.length));
    document.execCommand("styleWithCSS", false, "false");
    for (const x of root.querySelectorAll<HTMLElement>("[style]")) {
      const i = [...COLOURS, null].findIndex((_, n) => x.style.backgroundColor === paint(n));
      if (i < 0) continue;
      const mark = COLOURS[i] && document.createElement("mark");
      if (mark) mark.dataset.hl = COLOURS[i];
      if (x.tagName === "SPAN") { if (mark) swap(x, mark); else x.replaceWith(...x.childNodes); }
      else { x.style.backgroundColor = ""; if (mark) { mark.append(...x.childNodes); x.append(mark); } }
    }
    painting.current = false;
    changed();
  }

  /** Puts something below the paragraph the cursor is in, with an empty paragraph after it to go on writing. */
  function put(nodes: Node[]) {
    const root = page.current!;
    let n: Node | null = spot.current && inPage(spot.current.startContainer) ? spot.current.startContainer : null;
    while (n && n.parentNode !== root) n = n.parentNode;
    const frag = document.createDocumentFragment(), last = nodes.at(-1)!;
    frag.append(...nodes);
    if (n) (n as Element).after(frag); else root.append(frag);
    if (n && (n as Element).tagName === "P" && !n.textContent!.trim()) (n as Element).remove();
    if (!(last as Element).nextElementSibling) (last as Element).after(blank());
    relabel();
    changed();
  }

  function table(op: "new" | "row" | "column" | "less-row" | "less-column" | "gone") {
    const node = (tag: string) => Object.assign(document.createElement(tag), { innerHTML: "<br>" });
    if (op === "new") return put([...toPage("| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n| | | |\n| | | |").children]);
    const cell = elementAt(back()?.startContainer ?? null)?.closest<HTMLTableCellElement>("td, th"), t = cell?.closest("table");
    if (!cell || !t) return;
    const tr = cell.closest("tr")!, rows = [...t.rows], i = cell.cellIndex, whole = t.closest("[data-table]") ?? t;
    if (op === "row") { const next = document.createElement("tr"); next.append(...[...tr.cells].map(() => node("td"))); if (tr.parentElement!.tagName === "THEAD") (t.tBodies[0] ?? t.createTBody()).prepend(next); else tr.after(next); document.getSelection()!.collapse(next.cells[0], 0); }
    else if (op === "column") { for (const r of rows) (r.cells[i] ?? r.lastElementChild)?.after(node(r.parentElement!.tagName === "THEAD" ? "th" : "td")); document.getSelection()!.collapse(tr.cells[i + 1], 0); }
    else if (op === "less-row" && tr.parentElement!.tagName !== "THEAD" && rows.length > 2) { const next = (tr.nextElementSibling ?? tr.previousElementSibling) as HTMLTableRowElement; tr.remove(); document.getSelection()!.collapse(next.cells[Math.min(i, next.cells.length - 1)], 0); }
    else if (op === "less-column" && tr.cells.length > 1) { rows.forEach((r) => r.cells[i]?.remove()); document.getSelection()!.collapse(tr.cells[Math.min(i, tr.cells.length - 1)], 0); }
    else if (op === "gone" || op === "less-column" || rows.length <= 2) { const p = blank(); whole.replaceWith(p); document.getSelection()!.collapse(p, 0); }
    else { toast("The first row holds the names of the columns, so it stays."); return; }
    changed();
  }

  function askLink() {
    const range = back(), old = elementAt(range?.startContainer ?? null)?.closest("a") ?? null, words = old?.textContent ?? range?.toString() ?? "";
    setAsk({ what: "link", href: old?.getAttribute("href") ?? "", words, picked: Boolean(words.trim()), old });
  }
  function saveLink(a: Extract<Asking, { what: "link" }>) {
    const typed = a.href.trim(), href = /^(https?:|mailto:|\/|#)/i.test(typed) ? typed : /^[^\s@/]+@[^\s@]+\.[a-z]+$/i.test(typed) ? `mailto:${typed}` : `https://${typed}`;
    if (a.old) { a.old.setAttribute("href", href); changed(); return; }
    if (a.picked) { run("createLink", href); return; }
    const link = Object.assign(document.createElement("a"), { textContent: a.words.trim() || typed });
    link.setAttribute("href", href);
    run("insertHTML", `${link.outerHTML} `);
  }

  function askBox(old: HTMLElement | null) {
    const parts = old ? [...old.children].flatMap((c) => (/^[UO]L$/.test(c.tagName) ? [...c.children] : [c])).map((c) => lineOf(c)).filter(Boolean) : [];
    const title = parts[0]?.match(/^\*\*(.+)\*\*$/)?.[1];
    setAsk({ what: "box", old, title: title?.replace(/\\(.)/g, "$1") ?? "", lines: (title === undefined ? parts : parts.slice(1)).join("\n") });
  }
  function saveBox(a: Extract<Asking, { what: "box" }>) {
    const lines = a.lines.split("\n").map((l) => l.replace(/^\s*[-*•]\s+/, "").trim()).filter(Boolean), title = a.title.trim().replace(/[\\*_`[\]|=]/g, "\\$&");
    const [box] = toPage([...(title ? [`!> **${title}**`, "!>"] : []), ...lines.map((l) => `!> - ${l}`)].join("\n")).children;
    if (!box) return;
    if (a.old) { a.old.replaceWith(box); relabel(); changed(); } else put([box]);
  }
  const open = (el: Element | null) => {
    const old = el?.closest<HTMLElement>("aside, figure");
    if (!old || !inPage(old)) return false;
    if (old.tagName === "ASIDE") askBox(old); else { const c = old.querySelector("figcaption"); setAsk({ what: "picture", old, caption: c ? lineOf(c) : "" }); }
    return true;
  };
  function savePicture(a: Extract<Asking, { what: "picture" }>) {
    const src = a.old.querySelector("img")!.getAttribute("src")!, [figure] = toPage(`![${a.caption.replace(/\s+/g, " ").trim()}](${src})`).children;
    if (figure) a.old.replaceWith(figure);
    relabel();
    changed();
  }

  async function addPicture(file: File) {
    const src = await onImage(file);
    if (src) put([...toPage(`![](${src})`).children]);
  }

  /** Anything pasted or dropped is read without running it, and only what a post can hold goes in. */
  function insert(from: DataTransfer) {
    const html = from.getData("text/html"), md = pasted(html, from.getData("text/plain"));
    const picture = [...from.files].find((f) => f.type.startsWith("image/"));
    if (picture && !md.trim()) { void addPicture(picture); return; }
    if (!md.trim()) return;
    const nodes = [...toPage(md).children], range = back();
    const lost = html && new DOMParser().parseFromString(html, "text/html").querySelectorAll("img").length > nodes.filter((n) => n.matches("figure")).length;
    if (elementAt(range?.startContainer ?? null)?.closest("td, th") && !nodes.some((n) => n.matches("[data-table], aside, figure"))) run("insertHTML", nodes.map((n) => (n.matches("ul, ol") ? [...n.children] : [n]).map((x) => x.innerHTML).join(" ")).join(" "));
    else if (!range || nodes.some((n) => n.matches("[data-table], aside, figure"))) put(nodes);
    else if (nodes.length === 1 && nodes[0].tagName === "P") run("insertHTML", nodes[0].innerHTML);
    else if (elementAt(range.startContainer)?.closest("li") && !nodes.every((n) => n.matches("ul, ol"))) put(nodes); // below the list
    else {
      // Inside a heading or a quote everything would turn into one, so it goes into a paragraph of its own.
      if (!range.collapsed) document.execCommand("delete");
      const inside = () => { const el = elementAt(document.getSelection()!.anchorNode)?.closest<HTMLElement>("h2, h3, blockquote"); return el && inPage(el) ? el : null; };
      if (inside()?.textContent!.trim()) document.execCommand("insertParagraph");
      const old = inside();
      if (old) { const p = blank(); if (old.textContent!.trim()) old.before(p); else old.replaceWith(p); document.getSelection()!.collapse(p, 0); }
      spot.current = null;
      run("insertHTML", nodes.map((n) => n.outerHTML).join(""));
    }
    if (lost) toast("Pictures don't come along when you paste. Add them with the Picture button.");
  }

  const Tool = ({ icon, name, on, act, children, off }: { icon?: IconName; name: string; on?: boolean; act: () => void; children?: React.ReactNode; off?: boolean }) => (
    <button type="button" className="btn small ghost icon" title={name} aria-label={name} aria-pressed={on} disabled={off} onMouseDown={(e) => e.preventDefault()} onClick={act}>{icon ? <Icon name={icon} size={16} /> : children}</button>
  );
  const Word = ({ act, children }: { act: () => void; children: React.ReactNode }) => <button type="button" className="btn small ghost" onMouseDown={(e) => e.preventDefault()} onClick={act}>{children}</button>;
  const shut = (e: React.FormEvent<HTMLElement> | React.MouseEvent<HTMLElement>) => e.currentTarget.closest("dialog")?.close();
  return (
    <>
      <div className={s.tools} role="toolbar" aria-label="Formatting">
        <select aria-label="Text style" value={at.style} disabled={at.table} onChange={(e) => setStyle(e.target.value as Style)}>{STYLES.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select><i />
        <Tool name="Bold (Ctrl B)" on={at.bold} act={() => run("bold")}><b>B</b></Tool><Tool name="Italic (Ctrl I)" on={at.italic} act={() => run("italic")}><em>I</em></Tool>
        <Menu className="btn small ghost icon" name="Highlight colour" title="Highlight colour" label={<Icon name="marker" size={16} />}>
          {COLOURS.map((c) => <button key={c} type="button" className="opt" onClick={() => highlight(c)}><span className={s.swatch} data-hl={c} />{c[0].toUpperCase() + c.slice(1)}</button>)}
          <button type="button" className="opt" onClick={() => highlight(null)}><span className={s.swatch} />No highlight</button>
        </Menu>
        <Tool icon="link" name="Link (Ctrl K)" on={at.link} act={askLink} /><i />
        <Tool icon="bullets" name="Bullet list" on={at.ul} off={at.table} act={() => run("insertUnorderedList")} /><Tool icon="numbers" name="Numbered list" on={at.ol} off={at.table} act={() => run("insertOrderedList")} /><i />
        <Tool icon="image" name="Picture" act={() => files.current?.click()} /><Tool icon="table" name="Table" off={at.table} act={() => table("new")} /><Tool icon="box" name="Highlight box" act={() => askBox(null)} />
        {at.table && <><i /><Word act={() => table("row")}>Add row</Word><Word act={() => table("column")}>Add column</Word><Word act={() => table("less-row")}>Delete row</Word><Word act={() => table("less-column")}>Delete column</Word><Word act={() => table("gone")}>Delete table</Word></>}
        <input ref={files} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addPicture(f); }} />
      </div>
      <div ref={page} className={`${s.prose} ${s.write}`} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Text of the post" data-empty={empty} data-placeholder="Write or paste your post here."
        onInput={changed} onPaste={(e) => { e.preventDefault(); insert(e.clipboardData); }}
        onDrop={(e) => { e.preventDefault(); insert(e.dataTransfer); }}
        onClick={(e) => { open(e.target as Element); }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); askLink(); }
          else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "u") e.preventDefault(); // a post has no underlining
          else if (e.key === "Enter" && (e.target as Element).matches("aside, figure") && open(e.target as Element)) e.preventDefault();
        }} />
      {ask?.what === "link" && <Dialog title={ask.old ? "Change the link" : "Add a link"} onClose={() => setAsk(null)}>
        <form className="section" onSubmit={(e) => { e.preventDefault(); shut(e); saveLink(ask); }}>
          <div className="field"><label htmlFor="link-to">Web address, email or page on this site</label><input id="link-to" autoFocus required value={ask.href} placeholder="example.com or /pricing" onChange={(e) => setAsk({ ...ask, href: e.target.value })} /></div>
          {!ask.picked && <div className="field"><label htmlFor="link-words">Words to show</label><input id="link-words" value={ask.words} onChange={(e) => setAsk({ ...ask, words: e.target.value })} /><span className="help">Left empty, it shows the address.</span></div>}
          <div className="foot">{ask.old && <button type="button" className="btn" onClick={(e) => { shut(e); ask.old!.replaceWith(...ask.old!.childNodes); changed(); }}>Remove link</button>}<button className="btn primary" disabled={!ask.href.trim()}>Save</button></div>
        </form>
      </Dialog>}
      {ask?.what === "box" && <Dialog title={ask.old ? "Change the box" : "Add a highlight box"} onClose={() => setAsk(null)}>
        <form className="section" onSubmit={(e) => { e.preventDefault(); shut(e); saveBox(ask); }}>
          <div className="field"><label htmlFor="box-title">Title</label><input id="box-title" autoFocus value={ask.title} onChange={(e) => setAsk({ ...ask, title: e.target.value })} /></div>
          <div className="field"><label htmlFor="box-lines">Short lines</label><textarea id="box-lines" rows={5} value={ask.lines} onChange={(e) => setAsk({ ...ask, lines: e.target.value })} /><span className="help">One per line. **Two stars** make words bold, and [words](/pricing) make a link.</span></div>
          <div className="foot">{ask.old && <button type="button" className="btn" onClick={(e) => { shut(e); ask.old!.remove(); changed(); }}>Remove box</button>}<button className="btn primary" disabled={!ask.title.trim() && !ask.lines.trim()}>Save</button></div>
        </form>
      </Dialog>}
      {ask?.what === "picture" && <Dialog title="Picture" onClose={() => setAsk(null)}>
        <form className="section" onSubmit={(e) => { e.preventDefault(); shut(e); savePicture(ask); }}>
          <div className="field"><label htmlFor="caption">What it shows</label><input id="caption" autoFocus value={ask.caption} onChange={(e) => setAsk({ ...ask, caption: e.target.value })} /><span className="help">Shown under the picture, and read out to people who can’t see it.</span></div>
          <div className="foot"><button type="button" className="btn" onClick={(e) => { shut(e); ask.old.remove(); changed(); }}>Remove picture</button><button className="btn primary">Save</button></div>
        </form>
      </Dialog>}
    </>
  );
}
