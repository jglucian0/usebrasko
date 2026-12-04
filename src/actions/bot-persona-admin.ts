"use server";

import { eq } from "drizzle-orm";

import { botPersonaSchema, type BotPersona } from "@/core/store/bot-persona";
import { db } from "@/infra/db";
import { storeSettings } from "@/infra/db/schema";
import { loadStoreSettings } from "@/infra/db/store-settings";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";

import { guardOwner } from "./owner-guard";
import { fromZod, success, type ActionResult } from "./result";

/** Salva a personalidade da atendente da loja do dono logado (o tenant vem sempre da sessão). */
export async function saveBotPersona(input: unknown): Promise<ActionResult<BotPersona>> {
  return guardOwner(async (session) => {
    const parsed = botPersonaSchema.safeParse(input);
    if (!parsed.success) return fromZod(parsed.error);

    await loadStoreSettings(session.tenantId); // garante o registro único
    await db.update(storeSettings).set({ botPersona: parsed.data }).where(eq(storeSettings.tenantId, session.tenantId));
    revalidateStoreCache(CACHE_TAGS.storeConfig);
    return success(parsed.data);
  });
}
