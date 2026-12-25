import { z } from "zod";
import { AppError } from "@/core/errors";
import { decide } from "@/core/team";
import { errorResponse } from "@/server/api";

const Answer = z.object({ versionId: z.string().max(100), seen: z.string().max(100), decision: z.enum(["approved", "changes"]), name: z.string().trim().min(1, "Add your name.").max(80), note: z.string().max(2000).default("") });

/** A client's answer. The link is the permission: it only reaches the posts it was made for. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const parsed = Answer.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new AppError("invalid", parsed.error.issues.map((i) => i.message).join(" "));
    return Response.json(await decide((await params).token, parsed.data));
  } catch (e) {
    return errorResponse(e);
  }
}
