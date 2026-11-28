import type { MetadataRoute } from "next";

import { getRequestBrand } from "@/infra/brand/get-brand";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const found = await getRequestBrand();
  if (!found) return [];
  return [{ url: found.origin, lastModified: new Date(), changeFrequency: "daily", priority: 1.0 }];
}
