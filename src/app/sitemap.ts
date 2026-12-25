import type { MetadataRoute } from "next";
import { PAGES, SITE } from "@/core/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return Object.entries(PAGES).map(([path, p]) => ({ url: SITE + path, lastModified: p.changed }));
}
