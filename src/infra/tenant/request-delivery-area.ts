import { cache } from "react";

import { DEFAULT_DELIVERY_AREA, deliveryAreaFor, type DeliveryArea } from "@/core/delivery/area";
import { getCachedStoreConfig } from "@/lib/cache/store-cache";

import { getTenantRef } from "./resolve";

/**
 * Área de entrega da loja que atende ESTA requisição (pelo endereço do site), lida do cache. Sem loja ou com falha na
 * leitura volta à área padrão (Maringá-PR, o comportamento de sempre).
 */
export const getRequestDeliveryArea = cache(async (): Promise<DeliveryArea> => {
  try {
    const ref = await getTenantRef();
    if (!ref) return DEFAULT_DELIVERY_AREA;
    const config = await getCachedStoreConfig(ref.id);
    if (!config) return DEFAULT_DELIVERY_AREA;
    const flagship = config.tenant.slug === (process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer");
    return deliveryAreaFor(flagship, config.settings.deliveryRules);
  } catch {
    return DEFAULT_DELIVERY_AREA;
  }
});
