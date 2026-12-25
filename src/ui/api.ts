export class ApiError extends Error { constructor(message: string, readonly code: string) { super(message); } }

/** Call WePosted's own API from a screen. Throws an ApiError whose message can be shown as it is. */
export async function api<T = unknown>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const brand = document.querySelector<HTMLElement>("[data-brand]")?.dataset.brand; // the brand this page shows
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, { method, headers: { ...(brand ? { "x-weposted-brand": brand } : {}), ...(form || body === undefined ? {} : { "content-type": "application/json" }) }, body: form ? body : body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError("Can't reach WePosted. Check your connection and try again.", "network");
  }
  const data = await res.json().catch(() => null);
  if (res.ok) return data as T;
  if (res.status === 401) throw new ApiError("You've been signed out. Reload the page to sign in again.", "unauthorized");
  throw new ApiError(data?.error?.message ?? "WePosted hit an unexpected error. Reload the page and try again.", data?.error?.code ?? "internal");
}
/** Upload a file. Large ones go straight to storage when the server's host limits request sizes. */
export async function uploadFile<T>(file: File): Promise<T> {
  if (file.size > 4_000_000) {
    const { url, ticket } = await api<{ url: string | null; ticket: string | null }>("POST", "/media/uploads", { bytes: file.size });
    if (url) {
      const res = await fetch(url, { method: "PUT", body: file }).catch(() => null);
      if (!res?.ok) throw new ApiError("The upload didn't finish. Check your connection and try again.", "network");
      return api<T>("POST", "/media/uploads/finish", { ticket, name: file.name });
    }
  }
  const form = new FormData();
  form.set("file", file);
  return api<T>("POST", "/media", form);
}
export const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : (console.error(e), "WePosted hit an unexpected error. Reload the page and try again."));
