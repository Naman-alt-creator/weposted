import type { AiRule } from "@/platforms/types";

/** What the platform asks when AI helped, beside the text it is about. */
export function AiRuleNote({ rule, children }: { rule: AiRule; children: React.ReactNode }) {
  return <div className="note"><p>{rule.says} <a className="link" href={rule.from} target="_blank" rel="noreferrer">Read the rules</a></p><p>{children}</p></div>;
}
