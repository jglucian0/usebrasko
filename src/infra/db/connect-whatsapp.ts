/**
 * Conecta o número de WhatsApp de uma loja (Cloud API da Meta): confere o token, grava cifrado e inscreve o app
 * (brasko_chatbot) na conta do cliente. Rode de novo para trocar o token ou o número.
 *
 * Uso:
 *   WA_TOKEN="<token do usuário do sistema>" npm run whatsapp:connect -- --slug loja1 --phone-number-id 123 --waba-id 456
 *   npm run whatsapp:connect:prod -- ...   (usa .env.production.local)
 *
 * O token vem da variável WA_TOKEN (não do argumento) para não ficar no histórico do terminal.
 */
import { eq } from "drizzle-orm";

import { connectTenantChannel } from "@/infra/whatsapp/channel";

import { db } from "./index";
import { tenants } from "./schema";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const slug = (arg("slug") ?? "").trim().toLowerCase();
  if (!slug) throw new Error("--slug é obrigatório.");
  const [tenant] = await db.select({ id: tenants.id, name: tenants.name }).from(tenants).where(eq(tenants.slug, slug)).limit(1);
  if (!tenant) throw new Error(`Não existe loja com o slug "${slug}".`);

  const result = await connectTenantChannel(tenant.id, {
    phoneNumberId: arg("phone-number-id"),
    wabaId: arg("waba-id"),
    accessToken: process.env.WA_TOKEN,
  });
  if (!result.ok) throw new Error(result.error);

  console.log(`WhatsApp da loja "${tenant.name}" conectado${result.displayPhone ? ` (${result.displayPhone})` : ""}.`);
  if (result.subscribed) {
    console.log("App inscrito na conta: as mensagens do número já chegam ao webhook.");
  } else {
    console.warn(`ATENÇÃO: o app NÃO foi inscrito na conta (${result.subscribeError}). Sem isso as mensagens recebidas não chegam.`);
    console.warn("Confira as permissões do token e rode o comando de novo, ou faça o passo manual do commit-pass.md.");
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
