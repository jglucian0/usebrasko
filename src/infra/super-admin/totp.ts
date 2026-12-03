/** Autenticador do operador: segredo cifrado, cada código vale uma vez. */
import { and, eq, isNull, lt, or } from "drizzle-orm";

import { matchTotp, newTotpSecret, otpauthUrl } from "@/core/super-admin/totp";
import { db } from "@/infra/db";
import { isUndefinedTable } from "@/infra/db/errors";
import { superAdminTotp } from "@/infra/db/schema";
import { integrationsEncryptionKey } from "@/infra/integrations/store";
import { decryptSecret, encryptSecret } from "@/infra/security/secret-box";

/** UNAVAILABLE = a migração ainda não rodou neste ambiente: não dá para exigir o que não pode ser configurado. */
export type TotpState = "ENABLED" | "NOT_ENABLED" | "UNAVAILABLE";

function requireKey(): string {
  const key = integrationsEncryptionKey();
  if (!key) throw new Error("Defina INTEGRATIONS_ENCRYPTION_KEY (ou PAYMENTS_ENCRYPTION_KEY) para ligar o autenticador.");
  return key;
}

const normalize = (email: string) => email.trim().toLowerCase();

async function load(email: string) {
  const [row] = await db.select().from(superAdminTotp).where(eq(superAdminTotp.email, normalize(email))).limit(1);
  return row ?? null;
}

export async function totpState(email: string): Promise<TotpState> {
  try {
    return (await load(email))?.confirmedAt ? "ENABLED" : "NOT_ENABLED";
  } catch (error) {
    if (isUndefinedTable(error)) return "UNAVAILABLE";
    throw error;
  }
}

/** Segredo a cadastrar no aplicativo. Enquanto não confirmado, é o mesmo a cada visita; confirmado, não é mais mostrado. */
export async function startTotpEnrollment(email: string): Promise<{ secret: string; url: string } | null> {
  const current = await load(email);
  if (current?.confirmedAt) return null;
  let secret: string;
  if (current) secret = await decryptSecret(requireKey(), current.secretEncrypted);
  else {
    secret = newTotpSecret();
    await db.insert(superAdminTotp).values({ email: normalize(email), secretEncrypted: await encryptSecret(requireKey(), secret) }).onConflictDoNothing();
    const saved = await load(email);
    secret = await decryptSecret(requireKey(), saved!.secretEncrypted);
  }
  return { secret, url: otpauthUrl(secret, normalize(email)) };
}

/** Confere e GASTA o código (o mesmo não serve de novo). `confirm` conclui o cadastro. */
export async function consumeTotp(email: string, code: string, opts: { confirm?: boolean; now?: Date } = {}): Promise<boolean> {
  const row = await load(email);
  if (!row || (!row.confirmedAt && !opts.confirm)) return false;
  const now = opts.now ?? new Date();
  const step = matchTotp(await decryptSecret(requireKey(), row.secretEncrypted), code, now, row.lastUsedStep);
  if (step === null) return false;
  const used = await db
    .update(superAdminTotp)
    .set({ lastUsedStep: step, ...(opts.confirm && !row.confirmedAt ? { confirmedAt: now } : {}) })
    .where(and(eq(superAdminTotp.email, row.email), or(isNull(superAdminTotp.lastUsedStep), lt(superAdminTotp.lastUsedStep, step))))
    .returning({ email: superAdminTotp.email });
  return used.length > 0;
}
