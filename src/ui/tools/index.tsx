import type { ReactNode } from "react";
import { PLATFORMS } from "@/platforms";
import type { Tool } from "@/core/tools";
import { Icon } from "../icons";
import { EngagementCalculator, UtmBuilder } from "./numbers";
import t from "./tools.module.css";
import { LlmsGenerator, OpenGraphChecker, RobotsChecker, SchemaGenerator } from "./website";
import { CharacterCounter, LinkedInFormatter, LinkedInPreview } from "./writing";

const CHANNELS = PLATFORMS.map((p) => ({ id: p.id, name: p.name, limit: p.maxText })), LINKEDIN = CHANNELS.find((c) => c.id === "linkedin")!.limit;
/** The tool itself, by the id of its page. */
export const WORKS: Record<string, ReactNode> = {
  "utm-builder": <UtmBuilder channels={CHANNELS} />, "linkedin-text-formatter": <LinkedInFormatter limit={LINKEDIN} />, "engagement-rate-calculator": <EngagementCalculator />,
  "character-counter": <CharacterCounter channels={CHANNELS} />, "open-graph-checker": <OpenGraphChecker />, "robots-txt-checker": <RobotsChecker />,
  "schema-markup-generator": <SchemaGenerator />, "linkedin-post-preview": <LinkedInPreview limit={LINKEDIN} />, "llms-txt-generator": <LlmsGenerator />,
};
export const ToolTile = ({ tool }: { tool: Pick<Tool, "channel" | "icon"> }) => tool.channel ? <img src={`/platforms/${tool.channel}.svg`} width={40} height={40} alt="" /> : <span className={t.tile} data-ink={tool.icon![1]} aria-hidden><Icon name={tool.icon![0]} size={20} /></span>;
