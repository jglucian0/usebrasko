import type { Metadata } from "next";

import { buildPlatformPageMetadata, platformOrigin } from "@/core/seo/platform";

export function platformPageMetadata(path: string, title: string, description: string): Metadata {
  return buildPlatformPageMetadata(platformOrigin(process.env.PLATFORM_BASE_DOMAIN), { path, title, description });
}
