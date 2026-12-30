import { MAX_IMAGE, type BlogPost } from "@/core/blog-shared";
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

/** Adds a picture and gives back its address. It goes straight to storage where the server's host limits request sizes. */
export async function addImage(file: File): Promise<string> {
  if (file.size > MAX_IMAGE) throw new ApiError("Pictures can be up to 5 MB.", "invalid");
  const { upload } = await send<{ upload: { id: string; url: string } | null }>("image", json({ bytes: file.size }));
  if (!upload) return (await send<{ src: string }>("image", { headers: { "content-type": "application/octet-stream" }, body: file })).src;
  const put = await fetch(upload.url, { method: "PUT", body: file }).catch(() => null);
  if (!put?.ok) throw new ApiError("The picture didn't finish uploading. Try again.", "network");
  return (await send<{ src: string }>("image", json({ id: upload.id }))).src;
}
