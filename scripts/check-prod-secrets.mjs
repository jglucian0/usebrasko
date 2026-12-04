/**
 * Confere os segredos de PRODUÇÃO sem mostrar valor nenhum.
 *
 * Uso: npm run secrets:check
 *
 * 1. Pergunta à Cloudflare os NOMES dos segredos do Worker (ela não devolve valores) e compara com o que o sistema usa.
 * 2. Se houver `.env.production.local`, confere só o FORMATO das chaves ali (tamanho), nunca imprime o conteúdo.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const REQUIRED = {
  Base: ["DATABASE_URL", "AUTH_SECRET", "CRON_SECRET", "DEFAULT_TENANT_SLUG"],
  "Cifras (NÃO trocar)": ["FISCAL_ENCRYPTION_KEY", "PAYMENTS_ENCRYPTION_KEY", "WHATSAPP_ENCRYPTION_KEY"],
  "Imagens (R2)": ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME", "R2_PUBLIC_URL", "R2_REPORTS_BUCKET_NAME"],
  "Pagamento (Asaas)": ["ASAAS_API_URL", "ASAAS_API_KEY", "ASAAS_WEBHOOK_TOKEN"],
  WhatsApp: [
    "WHATSAPP_PHONE_NUMBER_ID",
    "WHATSAPP_ACCESS_TOKEN",
    "WHATSAPP_APP_SECRET",
    "WHATSAPP_VERIFY_TOKEN",
    "WHATSAPP_SESSION_SECRET",
    "STORE_WHATSAPP",
    "WHATSAPP_AUTH_MODE",
    "WHATSAPP_OTP_DELIVERY",
    "PLATFORM_WHATSAPP_PHONE_NUMBER_ID",
    "PLATFORM_WHATSAPP_ACCESS_TOKEN",
  ],
  "Assistente (Gemini)": ["GEMINI_API_KEY"],
  "Segurança do login": ["TURNSTILE_SECRET_KEY", "SUPER_ADMIN_USERS"],
  "E-mail": ["RESEND_API_KEY", "RESEND_FROM"],
  "Push do entregador": ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"],
};

const OPTIONAL = [
  "WHATSAPP_TEMPLATE_WINBACK",
  "WHATSAPP_TEMPLATE_SECOND_ORDER",
  "WHATSAPP_TEMPLATE_CART",
  "WHATSAPP_TEMPLATE_REOPEN",
  "WHATSAPP_TEMPLATE_MILES_EXPIRY",
  "OPERATOR_ALERT_EMAILS",
  "BRASKO_SALES_WHATSAPP",
  "BRASKO_LEADS_EMAILS",
  "GEMINI_API_KEY_FALLBACK",
  "GEMINI_API_KEY_PAID",
  "ARCGIS_API_KEY",
  "META_CAPI_TOKEN",
  "SAIPOS_PARTNER_ID",
  "SAIPOS_SECRET",
  "SAIPOS_STORE_ID",
  "SAIPOS_WEBHOOK_SECRET",
];

/** O Worker não usa nenhum destes: guardar ali só aumenta o estrago de um vazamento. */
const REMOVE = [
  "SEED_ADMIN_EMAIL",
  "SEED_ADMIN_NAME",
  "SEED_ADMIN_PASSWORD",
  "SUPER_ADMIN_EMAILS",
  "SUPER_ADMIN_SECRET",
  "NEON_DATABASE_URL",
  "BACKUP_R2_ACCESS_KEY_ID",
  "BACKUP_R2_SECRET_ACCESS_KEY",
  "BACKUP_R2_ENDPOINT",
  "R2_ENDPOINT",
  "PIX_WEBHOOK_SECRET",
  "GOOGLE_REVIEW_URL",
  "OWNER_WHATSAPP_PHONE",
];

function workerSecrets() {
  const out = execSync("npx wrangler secret list", { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  return new Set(JSON.parse(out.slice(out.indexOf("["))).map((s) => s.name));
}

let names;
try {
  names = workerSecrets();
} catch {
  console.error("Não consegui listar os segredos. Faça login com `npx wrangler login` e tente de novo.");
  process.exit(1);
}

let missing = 0;
console.log("\n=== Segredos do Worker de produção (só os nomes) ===");
for (const [group, keys] of Object.entries(REQUIRED)) {
  console.log(`\n${group}`);
  for (const key of keys) {
    const ok = names.has(key);
    if (!ok) missing++;
    console.log(`  ${ok ? "ok   " : "FALTA"}  ${key}`);
  }
}

console.log("\nOpcionais (sem eles só a função correspondente fica desligada)");
for (const key of OPTIONAL) console.log(`  ${names.has(key) ? "ok   " : "-    "}  ${key}`);

const extra = REMOVE.filter((key) => names.has(key));
if (extra.length) {
  console.log("\nSobrando no Worker (apague com `npx wrangler secret delete NOME`):");
  for (const key of extra) console.log(`  ${key}`);
}

if (names.has("INTEGRATIONS_ENCRYPTION_KEY")) {
  console.log("\nATENÇÃO: INTEGRATIONS_ENCRYPTION_KEY existe e passa na frente da PAYMENTS_ENCRYPTION_KEY no autenticador e nas integrações.");
}

const file = ".env.production.local";
if (existsSync(file)) {
  const env = new Map(
    readFileSync(file, "utf8")
      .split(/\r?\n/)
      .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2].trim().replace(/^["']|["']$/g, "")]),
  );
  const bytes32 = (v) => Buffer.from(v, "base64").length === 32;
  const checks = [
    ["FISCAL_ENCRYPTION_KEY", bytes32, "32 bytes em base64"],
    ["PAYMENTS_ENCRYPTION_KEY", bytes32, "32 bytes em base64"],
    ["WHATSAPP_ENCRYPTION_KEY", bytes32, "32 bytes em base64"],
    ["INTEGRATIONS_ENCRYPTION_KEY", bytes32, "32 bytes em base64"],
    ["AUTH_SECRET", (v) => v.length >= 32, "32 caracteres ou mais"],
    ["CRON_SECRET", (v) => v.length >= 32, "32 caracteres ou mais"],
    ["WHATSAPP_SESSION_SECRET", (v) => v.length >= 32, "32 caracteres ou mais"],
    ["ASAAS_API_URL", (v) => !/sandbox/i.test(v), "endereço de produção (não sandbox)"],
  ];
  console.log(`\n=== Formato no ${file} (sua cópia local; a Cloudflare não mostra valores) ===`);
  for (const [key, valid, rule] of checks) {
    const value = env.get(key);
    if (!value) continue;
    console.log(`  ${valid(value) ? "ok    " : "REVER "}  ${key} (${rule})`);
  }
}

console.log(missing ? `\n${missing} segredo(s) obrigatório(s) faltando.\n` : "\nTodos os obrigatórios estão no Worker.\n");
process.exit(missing ? 1 : 0);
