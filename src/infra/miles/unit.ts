import { eq } from "drizzle-orm";

import { customerUnit } from "@/core/loyalty/voice";
import { db } from "@/infra/db";
import { tenants } from "@/infra/db/schema";

/** Unidade do programa de fidelidade da loja como o cliente a lê ("milhas" na loja de marca própria). */
export async function loadProgramUnit(tenantId: string): Promise<string> {
  const [tenant] = await db
    .select({ slug: tenants.slug, unit: tenants.loyaltyUnitLabel })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  const flagship = tenant?.slug === (process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer");
  return customerUnit(tenant?.unit, flagship);
}
