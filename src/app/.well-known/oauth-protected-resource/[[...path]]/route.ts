import { resourceMetadata } from "@/core/agent-access";
import { preflight, reply } from "@/server/oauth";

export const dynamic = "force-dynamic"; // the address is set on the server
export const GET = () => reply(resourceMetadata(), 200, "public, max-age=300");
export { preflight as OPTIONS };
