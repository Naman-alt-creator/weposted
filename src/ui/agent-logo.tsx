// Logos and cards for the pages about AI agents.
import Link from "next/link";
import { agentPath, type Agent } from "@/core/ai-agents";
import s from "./site.module.css";

export const AgentLogo = ({ a, size = 40 }: { a: Agent; size?: number }) => <img className={s.agent} src={`/agents/${a.logo}`} width={size} height={size} alt="" />;

export const AgentCards = ({ list }: { list: readonly Agent[] }) => (
  <ul className={s.rivals} data-plain>{list.map((a) => <li key={a.id}><Link href={agentPath(a)}><AgentLogo a={a} /><span><b>{a.name}</b><small>{a.where}</small></span></Link></li>)}</ul>
);
