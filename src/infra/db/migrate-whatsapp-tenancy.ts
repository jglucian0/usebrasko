/**
 * Loja em todas as tabelas do WhatsApp (sessões, mensagens, buffer e fila de retornos). Idempotente e numa transação:
 * ou aplica tudo, ou nada. Rodar ANTES do deploy e fazer o deploy em seguida (o código antigo não grava a loja).
 * Uso: npm run db:migrate-whatsapp-tenancy
 */
import { neon } from "@neondatabase/serverless";

import { defaultTenantSlug } from "../../core/tenant/default-tenant";
import { whatsappTenancyStatements } from "./whatsapp-tenancy-sql";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  const slug = defaultTenantSlug();
  const found = await sql`SELECT id FROM tenants WHERE slug = ${slug} LIMIT 1`;
  if (found.length === 0) throw new Error(`Loja padrão "${slug}" não encontrada (confira DEFAULT_TENANT_SLUG).`);
  await sql.transaction(whatsappTenancyStatements(slug).map((statement) => sql(statement)));
  console.log("isolamento do WhatsApp por loja ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
