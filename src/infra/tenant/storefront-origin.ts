import { and, asc, desc, eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";

import { storefrontOrigin } from "@/core/tenant/public-url";
import { db } from "@/infra/db";
import { tenantDomains, tenants } from "@/infra/db/schema";
import { SITE_URL } from "@/lib/site";
import { defaultTenantSlug } from "@/core/tenant/default-tenant";

/** Endereço público do cardápio de uma loja (cache de 1 h na tag `tenant`, a mesma dos endereços). */
export function getStorefrontOrigin(tenantId: string): Promise<string> {
  return unstable_cache(
    async () => {
      const [tenant] = await db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      if (!tenant) return SITE_URL;
      const [domain] = await db
        .select({ host: tenantDomains.host })
        .from(tenantDomains)
        .where(and(eq(tenantDomains.tenantId, tenantId), eq(tenantDomains.kind, "STOREFRONT")))
        .orderBy(desc(tenantDomains.isPrimary), asc(tenantDomains.createdAt))
        .limit(1);
      return storefrontOrigin({
        slug: tenant.slug,
        defaultSlug: defaultTenantSlug(),
        customHost: domain?.host,
        baseDomain: process.env.PLATFORM_BASE_DOMAIN,
        flagshipUrl: SITE_URL,
      });
    },
    ["storefront-origin", tenantId],
    { tags: ["tenant"], revalidate: 3600 },
  )().catch(() => SITE_URL);
}

/** Domínio próprio de cardápio da loja (o primário vence), para a URL canônica; nulo = só o endereço da plataforma. */
export function getCachedPrimaryHost(tenantId: string): Promise<string | null> {
  return unstable_cache(
    async () => {
      const [domain] = await db
        .select({ host: tenantDomains.host })
        .from(tenantDomains)
        .where(and(eq(tenantDomains.tenantId, tenantId), eq(tenantDomains.kind, "STOREFRONT")))
        .orderBy(desc(tenantDomains.isPrimary), asc(tenantDomains.createdAt))
        .limit(1);
      if (domain) return domain.host;
      const [tenant] = await db.select({ host: tenants.customDomain }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      return tenant?.host ?? null;
    },
    ["primary-host", tenantId],
    { tags: ["tenant"], revalidate: 3600 },
  )();
}
