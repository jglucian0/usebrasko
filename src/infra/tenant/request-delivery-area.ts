import { cache } from "react";

import { UNCONFIGURED_DELIVERY_AREA, deliveryAreaFor, type DeliveryArea } from "@/core/delivery/area";
import { getCachedStoreConfig } from "@/lib/cache/store-cache";

import { getTenantRef } from "./resolve";
import { isPassportBrand } from "@/core/themes/passport-travel/identity";

/**
 * Área de entrega da loja que atende ESTA requisição (pelo endereço do site), lida do cache. Sem loja ou com falha na
 * leitura devolve a área não configurada (nunca a cidade de outra loja).
 */
export const getRequestDeliveryArea = cache(async (): Promise<DeliveryArea> => {
  try {
    const ref = await getTenantRef();
    if (!ref) return UNCONFIGURED_DELIVERY_AREA;
    const config = await getCachedStoreConfig(ref.id);
    if (!config) return UNCONFIGURED_DELIVERY_AREA;
    const flagship = isPassportBrand(config.tenant.slug);
    return deliveryAreaFor(flagship, config.settings.deliveryRules);
  } catch {
    return UNCONFIGURED_DELIVERY_AREA;
  }
});
