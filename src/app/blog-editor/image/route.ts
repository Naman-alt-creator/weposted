import { finishImage, saveImage, startImage } from "@/core/blog-images";
import { MAX_IMAGE } from "@/core/blog-shared";
import { AppError } from "@/core/errors";
import { forFounder, nothing } from "@/server/founder";

/** With JSON: { bytes } asks where to send a picture, { id } says it has arrived. Anything else is the picture itself. */
export const POST = (req: Request) => forFounder(req, async () => {
  if (req.headers.get("content-type")?.startsWith("application/json")) {
    const { bytes, id } = (await req.json().catch(() => null)) ?? {};
    return typeof id === "string" ? { src: await finishImage(id) } : { upload: await startImage(Number(bytes)) };
  }
  if (Number(req.headers.get("content-length")) > MAX_IMAGE) throw new AppError("invalid", "Pictures can be up to 5 MB.");
  return { src: await saveImage(Buffer.from(await req.arrayBuffer())) };
});
export { nothing as GET, nothing as HEAD, nothing as PUT, nothing as PATCH, nothing as DELETE, nothing as OPTIONS };
