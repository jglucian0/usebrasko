"use server";

import { marketingInputSchema, saiposInputSchema } from "@/core/integrations/config";
import { removeSaipos, saveMarketingIntegrations, saveSaipos } from "@/infra/integrations/store";
import { errorSummary } from "@/infra/whatsapp/log";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";
import { verifySaiposCredentials } from "@/lib/saipos";

import { guardOwner } from "./owner-guard";
import { failure, fromZod, success, type ActionResult } from "./result";

/* Integrações da loja (somente OWNER; a loja vem da sessão, nunca do corpo). Segredos nunca voltam ao navegador. */

/** Confere as credenciais no Saipos, grava cifrado e devolve o webhook (o segredo aparece só esta vez). */
export async function connectSaipos(input: unknown): Promise<ActionResult<{ webhookKey: string; webhookSecret: string }>> {
  return guardOwner(async (session) => {
    const parsed = saiposInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    const checked = await verifySaiposCredentials(parsed.data);
    if (!checked.ok) return failure(checked.error);
    try {
      return success(await saveSaipos(session.tenantId, parsed.data));
    } catch (error) {
      console.error("[integracoes] falha ao salvar o Saipos:", errorSummary(error));
      return failure("Não foi possível salvar a conexão. Tente de novo.");
    }
  });
}

export async function disconnectSaipos(): Promise<ActionResult> {
  return guardOwner(async (session) => {
    await removeSaipos(session.tenantId);
    return success(null);
  });
}

export async function saveMarketingSettingsForStore(input: unknown): Promise<ActionResult> {
  return guardOwner(async (session) => {
    const parsed = marketingInputSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);
    try {
      await saveMarketingIntegrations(session.tenantId, parsed.data);
    } catch (error) {
      console.error("[integracoes] falha ao salvar anúncios:", errorSummary(error));
      return failure("Não foi possível salvar. Tente de novo.");
    }
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(null);
  });
}
