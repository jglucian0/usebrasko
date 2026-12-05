/**
 * Roda todos os migrate-*.ts (idempotentes) contra o banco do arquivo .env informado.
 *
 * Uso:
 *   npm run db:migrate-all          -> banco de TESTE (.env.local)
 *   npm run db:migrate-all:prod     -> banco de PRODUÇÃO (.env.production.local)
 *
 * Rode `npm run db:push` antes (cria as tabelas). Para a produção, confira o DATABASE_URL do arquivo.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const envFile = process.argv[2] ?? ".env.local";
if (!existsSync(envFile)) {
  console.error(`Arquivo ${envFile} não encontrado.`);
  process.exit(1);
}

const MIGRATIONS = [
  "auth-base",
  "store-settings",
  "map-usage",
  "kds",
  "delivery-team",
  "coupons",
  "followups",
  "marketing",
  "miles",
  "payment-events",
  "asaas",
  "saipos",
  "financial-alerts",
  "whatsapp",
  "bot-messages",
  "coupon-rules",
  "order-ratings",
  "marketing-ruler",
  "bot-knowledge",
  "admin-session",
  "abandoned-carts",
  "print",
  "courier",
  "customer-crm",
  "finance",
  "inventory",
  "banking",
  "dre-precision",
  "receipts",
  "recipe-components",
  "dine-in",
  "waiter-performance",
  "table-merge",
  "table-audit",
  "modules",
  "onboarding",
  "payment-credentials",
  "tenant-domains",
  "admin-email-unique",
  "white-label",
  "admin-password-reset",
  "admin-avatar",
  "whatsapp-channels",
  "loyalty-governance",
  "admin-phone",
  "panel-logo",
  "storefront-hero",
  "niche",
  "bot-persona",
  "store-theme",
  "links-page",
  "customer-portal",
  "single-source",
  "cash-register",
  "seo",
  "whatsapp-tenancy",
  "integrations",
  "send-claims",
  "operator-controls",
  "operator-alerts",
  "marketing-delivery",
  "api-usage",
];

console.log(`Migrando com ${envFile}\n`);
for (const name of MIGRATIONS) {
  console.log(`> migrate-${name}`);
  const r = spawnSync("npx", ["tsx", `--env-file=${envFile}`, `src/infra/db/migrate-${name}.ts`], {
    stdio: "inherit",
    shell: true,
  });
  if (r.status !== 0) {
    console.error(`\nFalhou em migrate-${name}. Corrija e rode de novo (os scripts são idempotentes).`);
    process.exit(r.status ?? 1);
  }
}
console.log("\nTodas as migrações concluídas.");
