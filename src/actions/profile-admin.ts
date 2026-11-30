"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { imageBelongsToTenant, isOwnImageUrl } from "@/core/admin/avatar";
import { getActiveAdminSession } from "@/infra/auth/active-session";
import { setAdminSessionCookie } from "@/infra/auth/session";
import { db } from "@/infra/db";
import { adminUsers, tenants } from "@/infra/db/schema";
import { CACHE_TAGS, revalidateStoreCache } from "@/lib/cache/cache-tags";

import { failure, fromZod, success, type ActionResult } from "./result";

/* Foto de perfil e logo da loja. Arquivo próprio: admin.ts já é grande demais para o compilador. */

const imageSchema = z.object({ url: z.string().trim().url().max(500).nullable() });

/** Só aceita imagem enviada pelo próprio painel (armazenamento da plataforma, pasta desta loja). */
function checkImage(url: string | null, tenantId: string, folder: "avatar" | "logo"): string | null {
  if (url === null) return null;
  if (!isOwnImageUrl(url, process.env.R2_PUBLIC_URL, process.env.MEDIA_EXTRA_HOSTS) || !imageBelongsToTenant(url, tenantId, folder)) {
    return "Imagem inválida. Envie a foto de novo.";
  }
  return null;
}

/** Foto de perfil do usuário logado (qualquer operador). O menu a lê do token, então o token é renovado. */
export async function saveMyAvatar(input: unknown): Promise<ActionResult> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  const parsed = imageSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const problem = checkImage(parsed.data.url, session.tenantId, "avatar");
  if (problem) return failure(problem);

  await db
    .update(adminUsers)
    .set({ avatarUrl: parsed.data.url })
    .where(and(eq(adminUsers.id, session.userId), eq(adminUsers.tenantId, session.tenantId)));
  await setAdminSessionCookie({ ...session, avatarUrl: parsed.data.url });
  return success(null);
}

/** Logo da loja (somente OWNER). Aparece no cartão da loja do menu e no cardápio das lojas sem logo fixa. */
export async function saveStoreLogo(input: unknown): Promise<ActionResult> {
  const session = await getActiveAdminSession();
  if (!session) return failure("Sessão expirada. Faça login novamente.");
  if (session.role !== "OWNER") return failure("Somente o proprietário pode trocar o logo da loja.");
  const parsed = imageSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const problem = checkImage(parsed.data.url, session.tenantId, "logo");
  if (problem) return failure(problem);

  await db.update(tenants).set({ logoUrl: parsed.data.url }).where(eq(tenants.id, session.tenantId));
  revalidateStoreCache(CACHE_TAGS.storeConfig);
  return success(null);
}
