/**
 * Cria uma loja nova (tenant) com o dono, e opcionalmente um endereço próprio. Pensado para lojas de teste e para
 * o cadastro manual dos primeiros clientes. A loja nasce com a ativação guiada pendente e só o núcleo do painel.
 *
 * Uso:
 *   npm run tenant:create -- --slug loja1 --name "Loja Teste 1" --email dono@exemplo.com --password "senha-forte" [--host loja1.exemplo.com.br] [--white-label]
 *   (--white-label = plano "marca própria": painel, login, erro e apps com o nome da loja, sem Brasko)
 *   npm run tenant:create:prod -- ...   (usa .env.production.local)
 */
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";

import { isValidTenantSlug, normalizeHost } from "@/core/tenant/host";

import { db } from "./index";
import { isUndefinedTable } from "./errors";
import { adminUsers, tenantDomains, tenants, type OpeningHours } from "./schema";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** Terça a domingo, 18h às 23h: ponto de partida; o dono ajusta na ativação. */
const OPENING_HOURS: OpeningHours = {
  "0": { enabled: true, open: "18:00", close: "23:00" },
  "1": { enabled: false, open: "18:00", close: "23:00" },
  "2": { enabled: true, open: "18:00", close: "23:00" },
  "3": { enabled: true, open: "18:00", close: "23:00" },
  "4": { enabled: true, open: "18:00", close: "23:00" },
  "5": { enabled: true, open: "18:00", close: "23:00" },
  "6": { enabled: true, open: "18:00", close: "23:00" },
};

async function main() {
  const slug = (arg("slug") ?? "").trim().toLowerCase();
  const name = (arg("name") ?? "").trim();
  const email = (arg("email") ?? "").trim().toLowerCase();
  const password = arg("password") ?? "";
  const host = normalizeHost(arg("host"));
  const whiteLabel = process.argv.includes("--white-label");

  if (!isValidTenantSlug(slug)) throw new Error("--slug inválido: 3 a 30 caracteres (a-z, 0-9, hífen no meio), fora dos nomes reservados.");
  if (name.length < 2) throw new Error("--name é obrigatório.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("--email inválido.");
  if (password.length < 8) throw new Error("--password precisa de no mínimo 8 caracteres.");

  const [slugTaken] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, slug)).limit(1);
  if (slugTaken) throw new Error(`Já existe uma loja com o slug "${slug}".`);
  const [emailTaken] = await db.select({ id: adminUsers.id }).from(adminUsers).where(eq(adminUsers.email, email)).limit(1);
  if (emailTaken) throw new Error("Este e-mail já é dono/usuário de outra loja. Cada e-mail pertence a uma loja só.");
  if (host) {
    const [hostTaken] = await db.select({ id: tenantDomains.id }).from(tenantDomains).where(eq(tenantDomains.host, host)).limit(1);
    if (hostTaken) throw new Error(`O endereço ${host} já pertence a uma loja.`);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const [tenant] = await db.insert(tenants).values({ name, slug, whiteLabel, openingHours: OPENING_HOURS }).returning({ id: tenants.id });
  await db.insert(adminUsers).values({ tenantId: tenant.id, name: "Proprietário", email, passwordHash, role: "OWNER" });
  if (host) await db.insert(tenantDomains).values({ tenantId: tenant.id, host, kind: "STOREFRONT", isPrimary: true });

  console.log(`Loja criada: ${name} (slug ${slug}).`);
  console.log(`Dono: ${email}`);
  console.log(whiteLabel ? "Plano: marca própria (sem Brasko)." : "Plano: padrão (painel e login Brasko).");
  if (host) console.log(`Endereço: ${host}`);
}

main().catch((error) => {
  if (isUndefinedTable(error)) console.error("Falta uma tabela neste banco. Rode antes: npm run db:migrate-tenant-domains (ou db:migrate-all) com o mesmo arquivo .env.");
  else console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
