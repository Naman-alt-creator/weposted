import { aiMode } from "@/ai/claude";

/** Without an Anthropic key the AI buttons return sample text. Say so, or it reads as the real thing. */
export const AiOff = ({ className = "strip" }: { className?: string }) => aiMode() === "demo" ? <p className={className} role="note"><b style={{ fontWeight: 500 }}>AI writing isn&apos;t switched on yet.</b> The AI buttons give sample text until an Anthropic API key is added on the server.</p> : null;
