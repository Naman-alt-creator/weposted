import { registerClient } from "@/core/agent-access";
import { answering, preflight } from "@/server/oauth";

export const POST = answering((_, raw) => registerClient(raw), 201);
export { preflight as OPTIONS };
