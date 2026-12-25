import { currentUserId } from "@/auth";
import { serveMedia } from "@/server/media";

export const GET = async (req: Request, { params }: { params: Promise<{ id: string }> }) => serveMedia(req, (await params).id.replace(/\.\w+$/, ""), currentUserId);
