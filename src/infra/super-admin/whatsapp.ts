import { asc, eq } from "drizzle-orm";

import { db } from "@/infra/db";
import { tenants, tenantWhatsappChannels } from "@/infra/db/schema";

export type WhatsappChannelOverview = {
  tenantId: string;
  name: string;
  slug: string;
  isPlatformDefault: boolean;
  channel: {
    phoneNumberId: string;
    wabaId: string;
    displayPhone: string | null;
    tokenLast4: string;
    status: string;
    subscribed: boolean;
    subscribeError: string | null;
  } | null;
};

/** Há tabela de canais no banco? (a migração pode ainda não ter rodado). */
export async function channelsTableExists(): Promise<boolean> {
  try {
    await db.select({ id: tenantWhatsappChannels.tenantId }).from(tenantWhatsappChannels).limit(1);
    return true;
  } catch {
    return false;
  }
}

/** Lojas com o número de WhatsApp de cada uma. Nunca devolve o token (só os 4 últimos caracteres). */
export async function listWhatsappChannels(): Promise<WhatsappChannelOverview[]> {
  const rows = await db
    .select({
      tenantId: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      phoneNumberId: tenantWhatsappChannels.phoneNumberId,
      wabaId: tenantWhatsappChannels.wabaId,
      displayPhone: tenantWhatsappChannels.displayPhone,
      last4: tenantWhatsappChannels.accessTokenLast4,
      status: tenantWhatsappChannels.status,
      subscribedAt: tenantWhatsappChannels.subscribedAt,
      subscribeError: tenantWhatsappChannels.subscribeError,
    })
    .from(tenants)
    .leftJoin(tenantWhatsappChannels, eq(tenantWhatsappChannels.tenantId, tenants.id))
    .orderBy(asc(tenants.createdAt));
  const defaultSlug = process.env.DEFAULT_TENANT_SLUG ?? "passaporteburguer";
  return rows.map((r) => ({
    tenantId: r.tenantId,
    name: r.name,
    slug: r.slug,
    isPlatformDefault: r.slug === defaultSlug,
    channel: r.phoneNumberId
      ? {
          phoneNumberId: r.phoneNumberId,
          wabaId: r.wabaId ?? "",
          displayPhone: r.displayPhone,
          tokenLast4: r.last4 ?? "",
          status: r.status ?? "ACTIVE",
          subscribed: Boolean(r.subscribedAt),
          subscribeError: r.subscribeError,
        }
      : null,
  }));
}

/** Desconecta o número da loja (apaga o token guardado). Sem canal, a loja não envia nada pelo WhatsApp. */
export async function disconnectWhatsappChannel(tenantId: string): Promise<void> {
  await db.delete(tenantWhatsappChannels).where(eq(tenantWhatsappChannels.tenantId, tenantId));
}
