/**
 * WhatsApp por loja com SQL real (PGlite): a conversa simulada e o link assinado usam os dados da PRÓPRIA loja, o
 * telefone interno do dono nunca vai a público e o endereço respeita o toggle de atendimento físico.
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { storeSettings, tenants } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedProduct, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { simulateTurn, type SimulatorLine } from "@/infra/super-admin/turn-simulator";
import { loadStoreSimulation } from "@/infra/super-admin/whatsapp-simulator";

import { businessWhatsAppNumber } from "./quick-cart";
import { signWhatsAppToken, verifyWhatsAppToken } from "./session-token";
import { getTenantId } from "./shared";
import { runWithTenantScope } from "./tenant-scope";

const OWNER = "44911112222";
const day = { enabled: true, open: "00:00", close: "23:59" };
const hours = { "0": day, "1": day, "2": day, "3": day, "4": day, "5": day, "6": day };

async function newStore(opts: { name: string; slug: string; phone: string; product: string; address: string; physical: boolean }) {
  const { db } = await getTestDb();
  const id = await seedTenant(db);
  await db.update(tenants).set({ name: opts.name, slug: opts.slug, phoneWhatsapp: opts.phone, openingHours: hours }).where(eq(tenants.id, id));
  await db.insert(storeSettings).values({
    tenantId: id,
    openingHours: hours,
    address: opts.address,
    hasPhysicalAddress: opts.physical,
    ownerPhone: OWNER,
    deliveryRules: { restrictToCity: true, city: "Manoel Ribas - PR", maxRadiusKm: 5, baseAddress: "", baseLatitude: -24.5, baseLongitude: -51.6, bands: [{ maxKm: 5, feeCents: 400 }] },
  });
  await seedProduct(db, id, opts.product, 2500);
  return id;
}

beforeEach(async () => {
  process.env.WHATSAPP_SESSION_SECRET = "test-secret-with-enough-length-32";
  vi.stubEnv("PLATFORM_BASE_DOMAIN", "usebrasko.com.br");
  vi.stubEnv("WHATSAPP_BUSINESS_NUMBER", "5543900000000");
  await resetTestDb();
});

describe("conversa de cada loja", () => {
  it("usa nome, cardápio, endereço, telefone público e domínio da própria loja", async () => {
    const divino = await newStore({ name: "Divino Burguer", slug: "divinoburguer", phone: "5544988887777", product: "Burger Salada", address: "Rua Um, 1", physical: true });
    const armazem = await newStore({ name: "Armazém Dona Luiza", slug: "armazemdonaluiza", phone: "5544977776666", product: "Cappuccino", address: "Rua Dois, 2", physical: false });

    const a = (await loadStoreSimulation(divino))!;
    const b = (await loadStoreSimulation(armazem))!;
    const textA = JSON.stringify(a);
    const textB = JSON.stringify(b);

    expect(textA).toContain("Divino Burguer");
    expect(textA).toContain("Burger Salada");
    expect(textA).toContain("https://divinoburguer.usebrasko.com.br/cardapio-rapido?token=SIMULACAO");
    expect(textA).not.toContain("Cappuccino");
    expect(a.store.address).toBe("Rua Um, 1");
    expect(a.store.publicPhone).toBe("5544988887777");
    expect(a.simulation.order).toMatchObject({ deliveryType: "DELIVERY", totalCents: 2900 });
    expect(a.simulation.newCustomer.at(-1)?.payload).toMatchObject({ type: "interactive", interactive: { type: "cta_url" } });

    expect(textB).toContain("Cappuccino");
    expect(b.store.address).toBeNull();
    expect(textB).not.toContain("Rua Dois");
    expect(textB).not.toContain("Pronto para retirada");

    for (const text of [textA, textB]) {
      expect(text).not.toContain(OWNER);
      expect(text).not.toMatch(/passaporte|maring|carimb|embarque|milhas|✈/i);
    }
  });

  it("conversa de teste: atalho sem IA, tempo medido e o que passou de 2 h fica fora do atendimento", async () => {
    const id = await newStore({ name: "Divino Burguer", slug: "divinoburguer", phone: "5544988887777", product: "Burger Salada", address: "Rua Um, 1", physical: true });
    const now = new Date();
    const generate = vi.fn(async () => ({ role: "model" as const, parts: [{ text: "Estamos sim! O que você procura?" }] }));

    const menu = await simulateTurn(id, { text: "quero ver o cardápio", history: [], now }, { generate });
    expect(menu).toMatchObject({ route: "fast_menu", button: "Cardápio Rápido" });
    expect(menu.timings.debounceMs).toBe(0);
    expect(generate).not.toHaveBeenCalled();

    const history: SimulatorLine[] = [
      { role: "user", content: "5", at: now.getTime() - 3 * 3_600_000 },
      { role: "assistant", content: "Muito obrigado pelo carinho!", at: now.getTime() - 3 * 3_600_000 + 1 },
    ];
    const later = await simulateTurn(id, { text: "Opa já tão atendendo?", history, now }, { generate });
    expect(later).toMatchObject({ route: "ai", reply: "Estamos sim! O que você procura?", button: null });
    expect(JSON.stringify(generate.mock.calls)).not.toContain("carinho");
  });

  it("o link assinado leva a loja: o fluxo web não cai na loja padrão", async () => {
    await newStore({ name: "Passaporte", slug: "passaporteburguer", phone: "5544900000001", product: "X", address: "A", physical: true });
    const divino = await newStore({ name: "Divino Burguer", slug: "divinoburguer", phone: "5544988887777", product: "Y", address: "B", physical: true });
    const token = await runWithTenantScope({ tenantId: divino }, async () => signWhatsAppToken({ phone: "5544999990000", purpose: "QUICK_MENU" }));
    expect(verifyWhatsAppToken(token)?.tenantId).toBe(divino);
    await runWithTenantScope({ tenantId: divino }, async () => {
      expect(await getTenantId()).toBe(divino);
      // "Voltar para o WhatsApp" é o número da própria loja, nunca o do ambiente.
      expect(await businessWhatsAppNumber()).toBe("5544988887777");
    });
    expect(await businessWhatsAppNumber()).toBe("5543900000000");
  });
});
