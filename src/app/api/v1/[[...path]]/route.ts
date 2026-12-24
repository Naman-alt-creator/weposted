import { after } from "next/server";
import { currentUserId } from "@/auth";
import { handleApi } from "@/server/api";
import { wakeQuietly } from "@/worker/serverless";

type Args = { params: Promise<{ path?: string[] }> };
const handle = async (req: Request, { params }: Args) => {
  if (process.env.VERCEL && req.method !== "GET") after(wakeQuietly);
  return handleApi(req, (await params).path ?? [], currentUserId);
};
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
export const maxDuration = 300;
