import { after } from "next/server";
import { handleMcp } from "@/server/mcp";
import { wakeQuietly } from "@/worker/serverless";

const change = (req: Request) => {
  if (process.env.VERCEL) after(wakeQuietly);
  return handleMcp(req);
};
export { handleMcp as GET, change as POST, handleMcp as DELETE };
export const maxDuration = 300;
