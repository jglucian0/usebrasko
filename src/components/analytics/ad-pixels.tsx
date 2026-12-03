import { getTenantRef } from "@/infra/tenant/resolve";
import { getCachedTrackingIds } from "@/lib/cache/store-cache";

import { AdPixelsClient } from "./ad-pixels-client";

/**
 * Meta Pixel e Google Analytics 4 DA LOJA do endereço acessado. Domínio da plataforma, painel único e endereço sem
 * loja não carregam nada; loja sem id cadastrado também não (as variáveis do ambiente são só da loja padrão).
 */
export async function AdPixels() {
  try {
    const ref = await getTenantRef();
    if (!ref) return null;
    const { pixelId, gaId } = await getCachedTrackingIds(ref.id);
    if (!pixelId && !gaId) return null;
    const safe = (id: string | null) => id?.replace(/[^A-Za-z0-9_-]/g, "") || null;
    return <AdPixelsClient pixelId={safe(pixelId)} gaId={safe(gaId)} />;
  } catch {
    return null; // anúncio nunca derruba a página
  }
}
