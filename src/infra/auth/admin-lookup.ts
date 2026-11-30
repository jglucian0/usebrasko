import { eq, sql } from "drizzle-orm";

import { db } from "@/infra/db";
import { adminUsers } from "@/infra/db/schema";

/**
 * O e-mail do painel é ÚNICO no sistema todo (índice único em `lower(email)`): ele identifica a pessoa E a loja,
 * então o login funciona no painel único (app.) sem perguntar a loja. Comparação sempre sem diferença de caixa.
 */
const sameEmail = (email: string) => sql`lower(${adminUsers.email}) = ${email.trim().toLowerCase()}`;

export async function findAdminByEmail(email: string) {
  const [user] = await db
    .select({
      id: adminUsers.id,
      tenantId: adminUsers.tenantId,
      name: adminUsers.name,
      role: adminUsers.role,
      isActive: adminUsers.isActive,
      passwordHash: adminUsers.passwordHash,
      tokenVersion: adminUsers.tokenVersion,
      avatarUrl: adminUsers.avatarUrl,
    })
    .from(adminUsers)
    .where(sameEmail(email))
    .limit(1);
  return user ?? null;
}

/** O e-mail já pertence a algum usuário, de qualquer loja? */
export async function isAdminEmailTaken(email: string): Promise<boolean> {
  const [row] = await db.select({ id: adminUsers.id }).from(adminUsers).where(sameEmail(email)).limit(1);
  return Boolean(row);
}
