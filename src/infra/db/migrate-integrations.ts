/**
 * Integrações por loja (Saipos, Meta Pixel/CAPI, Google Analytics) e corte do vínculo herdado das
 * outras lojas com o Saipos da loja padrão. Idempotente. Rodar ANTES do deploy.
 * Uso: npm run db:migrate-integrations
 */
import { neon } from "@neondatabase/serverless";

import { defaultTenantSlug } from "../../core/tenant/default-tenant";
import { integrationsStatements } from "./integrations-sql";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);
  const slug = defaultTenantSlug();
  const found = await sql`SELECT id FROM tenants WHERE slug = ${slug} LIMIT 1`;
  if (found.length === 0) throw new Error(`Loja padrão "${slug}" não encontrada (confira DEFAULT_TENANT_SLUG).`);
  await sql.transaction(integrationsStatements(slug).map((statement) => sql(statement)));

  /* Aviso (só leitura): pedidos de outras lojas que já tinham chegado ao PDV da loja padrão precisam de conferência lá. */
  const leaked = await sql`
    SELECT t.name, count(*)::int AS total FROM orders o JOIN tenants t ON t.id = o.tenant_id
     WHERE o.saipos_sync_status = 'SYNCED' AND t.slug <> ${slug}
       AND o.tenant_id NOT IN (SELECT tenant_id FROM tenant_integrations WHERE saipos_secret_encrypted IS NOT NULL)
     GROUP BY t.name`;
  if (leaked.length === 0) console.log("Nenhum pedido de outra loja chegou ao Saipos da loja padrão.");
  for (const row of leaked) console.log(`ATENÇÃO: ${row.total} pedido(s) de "${row.name}" foram enviados ao Saipos da loja padrão; confira no PDV.`);
  console.log("integrações por loja ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
