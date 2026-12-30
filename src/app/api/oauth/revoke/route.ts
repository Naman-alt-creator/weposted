import { endConnection } from "@/core/agent-access";
import { answering, preflight } from "@/server/oauth";

export const POST = answering((f) => endConnection(f.token));
export { preflight as OPTIONS };
