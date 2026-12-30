import { Icon } from "./icons";
import s from "./site.module.css";

/** Questions that open one at a time. Pass the same list to faqData, so search engines read the same words. */
export const Faq = ({ list }: { list: readonly (readonly [string, string])[] }) => (
  <div className={s.faq}>{list.map(([q, a], i) => <details key={q} name="faq" open={i === 0}><summary>{q}<Icon name="down" /></summary><p>{a}</p></details>)}</div>
);
export const faqData = (id: string, list: readonly (readonly [string, string])[]) => ({ "@context": "https://schema.org", "@type": "FAQPage", "@id": id, mainEntity: list.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })) });
