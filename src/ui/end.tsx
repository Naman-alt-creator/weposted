import s from "./site.module.css";

/** The one thing to do next, at the foot of every public page. On its own, so the blog's preview can show it too. */
export const End = ({ title, text }: { title: string; text: string }) => (
  <section className={s.last}><h2 className={s.h2}>{title}</h2><p>{text}</p><div className={s.row}><a className={`${s.b} ${s.ink}`} href="/signin">Get started</a></div></section>
);
