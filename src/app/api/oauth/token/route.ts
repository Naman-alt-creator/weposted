import { giveKey } from "@/core/agent-access";
import { answering, preflight } from "@/server/oauth";

export const POST = answering(giveKey);
export { preflight as OPTIONS };
