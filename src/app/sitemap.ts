import type { MetadataRoute } from "next";
import { EVERY, SITE } from "@/core/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return Object.entries(EVERY).map(([path, p]) => ({ url: SITE + path, lastModified: p.changed }));
}
