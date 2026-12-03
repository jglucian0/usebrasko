import { eq } from "drizzle-orm";

import { deliveryAreaFor, UNCONFIGURED_DELIVERY_AREA, type DeliveryArea } from "@/core/delivery/area";
import { isPassportBrand } from "@/core/themes/passport-travel/identity";
import { db } from "@/infra/db";
import { tenants } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";

/** Área de entrega e tempo médio de UMA loja, para os fluxos que partem do tenant (WhatsApp, crons), sem endereço de requisição. */
export async function loadTenantDelivery(tenantId: string): Promise<{ area: DeliveryArea; estimatedMinutes: number }> {
  const [[tenant], settings] = await Promise.all([
    db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId)).limit(1),
    loadStoreSettings(tenantId),
  ]);
  if (!tenant || !settings) return { area: UNCONFIGURED_DELIVERY_AREA, estimatedMinutes: 40 };
  return { area: deliveryAreaFor(isPassportBrand(tenant.slug), settings.deliveryRules), estimatedMinutes: settings.estimatedDeliveryMinutes };
}
