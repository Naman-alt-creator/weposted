import type { BlogPost } from "@/core/blog-shared";
import { ApiError } from "@/ui/api";

export type PostText = Pick<BlogPost, "title" | "description" | "body" | "topic" | "cover" | "slug">;
type Act = { do: "create" } | { do: "save"; id: string; post: PostText & { auto: boolean } } | { do: "schedule"; id: string; at: string } | { do: "publish" | "unpublish" | "delete"; id: string };

async function send<T>(path: string, init: RequestInit): Promise<T> {
  const res = await fetch(`/blog-editor/${path}`, { method: "POST", ...init }).catch(() => null);
  if (!res) throw new ApiError("Can't reach WePosted. Your text is still here. Check your connection.", "network");
  if (res.status === 404 && !res.headers.get("content-type")?.includes("json")) throw new ApiError("You've been signed out. Sign in again in another tab, then come back: your text is still here.", "unauthorized");
  const data = await res.json().catch(() => null);
  if (res.ok) return data as T;
  throw new ApiError(data?.error?.message ?? "That didn't work. Your text is still here, so try again.", data?.error?.code ?? "internal");
}
const json = (body: unknown): RequestInit => ({ headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
export const act = (a: Act) => send<BlogPost>("act", json(a));
