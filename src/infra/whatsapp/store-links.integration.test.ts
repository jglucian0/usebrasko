/**
 * A configuração de produção (NEXT_PUBLIC_APP_URL = painel) com SQL real (PGlite): o link de cada loja sai com o
 * endereço DELA, no atendimento, no agendador e nas páginas abertas por link.
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { tenantDomains, tenants, tenantWhatsappChannels } from "@/infra/db/schema";
import { encryptSecret } from "@/infra/security/secret-box";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { runInTenantWhatsAppChannel } from "./channel";
import { verifyWhatsAppToken } from "./session-token";
import { generateQuickMenuLink } from "./tools";
import { runForLinkToken, runInDefaultStore } from "./web-scope";
import { appUrl, checkoutUrl } from "./shared";

const KEY = Buffer.alloc(32, 9).toString("base64");
const PHONE = "5543999990000";
let passport = "";
let divino = "";
let armazem = "";

async function store(slug: string, opts: { host?: string; channel?: string } = {}) {
  const { db } = await getTestDb();
  const id = await seedTenant(db);
  await db.update(tenants).set({ slug }).where(eq(tenants.id, id));
  if (opts.host) await db.insert(tenantDomains).values({ tenantId: id, host: opts.host, kind: "STOREFRONT", isPrimary: true });
  if (opts.channel) {
    await db.insert(tenantWhatsappChannels).values({ tenantId: id, phoneNumberId: opts.channel, wabaId: "waba", accessTokenEncrypted: await encryptSecret(KEY, "token-" + slug) });
  }
  return id;
}

beforeEach(async () => {
  vi.unstubAllEnvs();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.usebrasko.com.br");
  vi.stubEnv("PLATFORM_BASE_DOMAIN", "usebrasko.com.br");
  vi.stubEnv("PLATFORM_PANEL_HOST", "app.usebrasko.com.br");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "env-number");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "env-token");
  vi.stubEnv("WHATSAPP_ENCRYPTION_KEY", KEY);
  vi.stubEnv("WHATSAPP_SESSION_SECRET", "test-secret-with-enough-length-32");
  await resetTestDb();
  passport = await store("passaporteburguer", { host: "passaporteburguer.com.br" });
  divino = await store("divinoburguer", { channel: "1111111111" });
  armazem = await store("armazemdonaluiza", { host: "pedidos.armazem.com.br", channel: "2222222222" });
});

const links = () => ({ menu: generateQuickMenuLink(PHONE).url, pay: checkoutUrl("pedido-1", PHONE) });
const tenantOf = (url: string) => verifyWhatsAppToken(new URL(url).searchParams.get("token")!)?.tenantId;

describe("cada loja com o próprio endereço (variável apontando para o painel)", () => {
  it("domínio próprio, subdomínio da plataforma e a loja padrão pelo número do ambiente", async () => {
    const cases = [
      [passport, "https://passaporteburguer.com.br/"],
      [divino, "https://divinoburguer.usebrasko.com.br/"],
      [armazem, "https://pedidos.armazem.com.br/"],
    ] as const;
    for (const [tenantId, base] of cases) {
      const { menu, pay } = await runInTenantWhatsAppChannel(tenantId, async () => links());
      expect([menu.startsWith(base + "cardapio-rapido?"), pay.startsWith(base + "pedido/")]).toEqual([true, true]);
      expect([tenantOf(menu), tenantOf(pay)]).toEqual([tenantId, tenantId]);
    }
    const inbound = await runInDefaultStore(async () => links());
    expect(inbound.menu.startsWith("https://passaporteburguer.com.br/cardapio-rapido?")).toBe(true);
    expect(tenantOf(inbound.menu)).toBe(passport);
  });

  it("a página aberta pelo link continua na loja dele", async () => {
    const menu = await runInTenantWhatsAppChannel(divino, async () => generateQuickMenuLink(PHONE).url);
    const base = await runForLinkToken(new URL(menu).searchParams.get("token"), async () => appUrl());
    expect(base).toBe("https://divinoburguer.usebrasko.com.br");
  });

  it("sem como saber o endereço de uma loja, nada é enviado (nunca o link de outra)", async () => {
    vi.stubEnv("PLATFORM_BASE_DOMAIN", "");
    const send = vi.fn();
    await expect(runInTenantWhatsAppChannel(divino, async () => send())).rejects.toThrow(/Endereço público/);
    expect(send).not.toHaveBeenCalled();
  });
});
