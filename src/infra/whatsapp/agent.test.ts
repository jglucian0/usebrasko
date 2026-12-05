import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* ---------- Banco falso: cada tabela devolve as linhas programadas ---------- */
const h = vi.hoisted(() => ({
  rows: new Map<unknown, unknown[]>(),
  writes: [] as { op: string; table: unknown; values?: unknown; set?: unknown }[],
  persona: undefined as unknown,
}));

vi.mock("@/infra/db", () => {
  const chain = (op: string, table?: unknown) => {
    const entry: { op: string; table: unknown; values?: unknown; set?: unknown } = { op, table };
    const api: Record<string, unknown> = {};
    for (const m of ["where", "orderBy", "limit", "onConflictDoNothing", "onConflictDoUpdate", "returning"]) {
      api[m] = () => api;
    }
    api.from = (t: unknown) => {
      entry.table = t;
      return api;
    };
    api.values = (v: unknown) => {
      entry.values = v;
      return api;
    };
    api.set = (v: unknown) => {
      entry.set = v;
      return api;
    };
    api.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
      if (op !== "select") h.writes.push(entry);
      return Promise.resolve(h.rows.get(entry.table) ?? []).then(resolve, reject);
    };
    // Os query builders do drizzle são promises completas (inclui .catch).
    api.catch = (reject: (e: unknown) => unknown) => (api.then as (a: unknown, b: unknown) => Promise<unknown>)(undefined, reject);
    return api;
  };
  return {
    db: {
      select: () => chain("select"),
      insert: (t: unknown) => chain("insert", t),
      update: (t: unknown) => chain("update", t),
      batch: async () => [],
    },
  };
});

const catalog = vi.hoisted(() => ({ value: [] as unknown[] }));
const catalogLoads = vi.hoisted(() => ({ n: 0 }));
vi.mock("@/infra/db/queries", () => ({
  loadCatalog: async () => {
    catalogLoads.n++;
    return catalog.value;
  },
  loadDeliveryZones: async () => [
    { id: "z1", neighborhood: "Demais bairros de Maringá", feeCents: 0, estimatedMinutes: 40, isActive: true },
  ],
}));
vi.mock("@/infra/db/store-settings", () => ({
  loadStoreSettings: async () => ({
    isOpenOverride: true,
    autoAcceptOrders: false,
    estimatedDeliveryMinutes: 40,
    openingHours: {},
    address: null,
    /* Sem personalidade: regras vazias (a loja não carrega, como sempre nestes testes). Com personalidade: loja válida. */
    deliveryRules: h.persona ? { bands: [], city: "Maringá - PR", maxRadiusKm: 10 } : {},
    botMessages: { reopenEnabled: false },
    botKnowledge: [],
    botPersona: h.persona,
  }),
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: () => undefined }));
vi.mock("@/infra/db/timeline", () => ({ recordTimelineEvent: async () => undefined }));
vi.mock("@/infra/payments/tenant-account", () => ({ isOnlinePaymentAvailable: async () => true }));
vi.mock("@/lib/saipos", () => ({ sendOrderToSaipos: vi.fn().mockResolvedValue(undefined) }));
const pix = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/infra/payments/asaas", () => ({ createPixCharge: pix.fn }));
vi.mock("./geocode", () => ({
  // Perto da loja (Zona 07) => faixa 1 do frete.
  geocodeAddress: async () => ({ lat: -23.42, lon: -51.94, city: "Maringá", neighborhood: "Zona 07", postalCode: null }),
}));
const wa = vi.hoisted(() => ({ cta: vi.fn().mockResolvedValue({}), text: vi.fn().mockResolvedValue({}) }));
vi.mock("./client", () => ({
  sendTemplateMessage: vi.fn(),
  sendInteractiveButtons: vi.fn(),
  sendCtaUrlButton: wa.cta,
  sendTextMessage: wa.text,
  downloadMedia: vi.fn(),
}));

import { customers, orderItems, orders, tenants, whatsappMessages, whatsappSessions } from "@/infra/db/schema";

import { buildUserParts, runBotTurn, type AgentDeps } from "./agent";
import { finalizeOrderAndCheckout } from "./order-flow";
import { verifyWhatsAppToken } from "./session-token";
import type { GeminiContent, GeminiRequest } from "./gemini";
import type { ToolContext } from "./shared";
import { executeTool, getAvailableMenu, getCustomerContext, resetMenuCache, TOOL_DECLARATIONS } from "./tools";
import { checkoutUrl } from "./shared";
import { INSIST_HANDOFF_REPLY, MENU_BUTTON_BODY, MENU_REMINDER_REPLIES, MENU_SENT_MARKER } from "./start-flow";
import { TOOL_NAMES } from "./sanitizer";
import type { TurnTiming } from "./agent";
import type { InboundMessage } from "./webhook";

const PHONE = "5543999999999";
const BURGER = "11111111-1111-4111-8111-111111111111";
const BACON = "22222222-2222-4222-8222-222222222222";

const msg = (over: Partial<InboundMessage> = {}): InboundMessage => ({
  wamid: "w1",
  phone: PHONE,
  mediaType: "text",
  content: "oi",
  raw: {},
  ...over,
});

const ctx = (): ToolContext => ({ phone: PHONE, afterReply: [], cta: null });

beforeEach(() => {
  process.env.WHATSAPP_SESSION_SECRET = "test-secret-with-enough-length-32";
  process.env.NEXT_PUBLIC_APP_URL = "https://app.test";
  h.rows.clear();
  h.writes.length = 0;
  h.persona = undefined;
  wa.cta.mockClear();
  resetMenuCache();
  catalogLoads.n = 0;
  wa.text.mockReset().mockResolvedValue({});
  pix.fn.mockReset();
  h.rows.set(tenants, [{ id: "t1", slug: "passaporteburguer", minOrderCents: 0 }]);
  catalog.value = [
    {
      id: "c1",
      name: "Burgers",
      products: [
        {
          id: BURGER,
          name: "Nova York",
          description: null,
          priceCents: 3500,
          isAvailable: true,
          addonGroups: [
            {
              id: "g1",
              name: "Extras",
              minSelections: 0,
              maxSelections: 2,
              addons: [{ id: BACON, name: "Bacon", priceCents: 500, maxQuantity: 2, isAvailable: true }],
            },
          ],
        },
      ],
    },
  ];
});

/* ---------------------------------------------------------------------- */

describe("tools: Cliente Novo vs Cadastrado", () => {
  it("novo: { isRegistered: false }", async () => {
    h.rows.set(customers, []);
    expect(await getCustomerContext(PHONE)).toEqual({ isRegistered: false });
  });

  it("cadastrado: nome, endereço e resumo do último pedido concluído", async () => {
    h.rows.set(customers, [{ id: "c1", name: "João da Silva", phone: "43999999999" }]);
    h.rows.set(orders, [
      {
        id: "o1",
        addressSnapshot: { street: "Rua A", number: "10", complement: null, reference: null, neighborhood: "Zona 07", district: "Zona 07" },
      },
    ]);
    h.rows.set(orderItems, [
      { productId: BURGER, productNameSnapshot: "Nova York", quantity: 1, addonsSnapshot: [] },
      { productId: null, productNameSnapshot: "Batata", quantity: 1, addonsSnapshot: [] },
    ]);
    const out = await getCustomerContext(PHONE);
    expect(out).toMatchObject({
      isRegistered: true,
      firstName: "João",
      lastOrderSummary: "1x Nova York + 1x Batata",
      defaultAddress: { street: "Rua A", number: "10", neighborhood: "Zona 07" },
    });
  });

  it("cliente com CPF: o contexto marca hasDocument (sem expor o CPF)", async () => {
    h.rows.set(customers, [{ id: "c1", name: "João", phone: "43996098333", documentNumber: "52998224725" }]);
    const out = await getCustomerContext("554396098333");
    expect(out).toMatchObject({ isRegistered: true, hasDocument: true });
    expect(JSON.stringify(out)).not.toContain("52998224725");
  });

  it("getCustomerContext e getAvailableMenu NÃO são mais tools (vão no systemInstruction)", async () => {
    const names = TOOL_DECLARATIONS.map((t) => t.name);
    expect(names).not.toContain("getCustomerContext");
    expect(names).not.toContain("getAvailableMenu");
    expect(await executeTool(ctx(), "getCustomerContext")).toMatchObject({ error: expect.stringContaining("desconhecida") });
  });

  it("menu: só disponíveis, com ids e centavos exatos", async () => {
    const out = await getAvailableMenu();
    expect(out.categories[0].products[0].priceCents).toBe(3500);
  });

  it("menu em cache por 1 minuto no isolate (não relê o catálogo a cada mensagem)", async () => {
    await getAvailableMenu();
    await getAvailableMenu();
    expect(catalogLoads.n).toBe(1);
    await getAvailableMenu(Date.now() + 60_000 + 1000);
    expect(catalogLoads.n).toBe(2);
  });

  it("link do Cardápio Rápido: token assinado, sem telefone puro; o texto do botão vem da IA (messageText) sem URL", async () => {
    const c = ctx();
    const out = (await executeTool(c, "sendQuickMenu", {
      messageText: "Claro, João! Abre aqui pra escolher 👇 [cardápio](https://x.com/y) www.site.com",
    })) as { sent: boolean };
    expect(out.sent).toBe(true);
    expect(JSON.stringify(out)).not.toContain("http"); // o modelo nunca vê a URL
    expect(c.afterReply).toHaveLength(0); // nada de mensagem extra depois
    expect(c.cta?.buttonText).toBe("Cardápio Rápido");
    expect(c.cta?.bodyText).toBe("Claro, João! Abre aqui pra escolher 👇 cardápio");
    expect(c.cta?.bodyText).not.toMatch(/https?:|www\.|\]\(/);
    expect(c.cta?.url).toMatch(/^https:\/\/app\.test\/cardapio-rapido\?token=/);
    expect(c.cta?.url).not.toContain(PHONE);
  });

  it("sendQuickMenu sem messageText (ou só com link) é recusado: sem botão e sem texto fixo", async () => {
    for (const args of [{}, { messageText: "   " }, { messageText: "https://app.menu-rapido.com/abc" }]) {
      const c = ctx();
      const out = (await executeTool(c, "sendQuickMenu", args)) as { sent: boolean; error?: string };
      expect(out.sent).toBe(false);
      expect(out.error).toMatch(/messageText/);
      expect(c.cta).toBeNull();
    }
  });

  it("declaração do tool: messageText obrigatório; só para quem pede cardápio/opções", () => {
    const decl = TOOL_DECLARATIONS.find((t) => t.name === "sendQuickMenu")!;
    expect(decl.parameters?.required).toEqual(["messageText"]);
    expect(decl.description).toMatch(/ÚNICO jeito de pedir/i);
  });
});

describe("updateCart (carrinho validado no servidor)", () => {
  const cartArgs = (over: Record<string, unknown> = {}) => ({
    items: [{ productId: BURGER, quantity: 2, addons: [{ addonId: BACON, quantity: 1 }], notes: "sem cebola" }],
    ...over,
  });

  it("calcula o subtotal em centavos no servidor (ignora preços enviados) e sobrescreve o draftCart", async () => {
    const out = (await executeTool(ctx(), "updateCart", { ...cartArgs(), subtotalCents: 1, totalCents: 1 })) as Record<string, unknown>;
    expect(out).toMatchObject({ ok: true, subtotalCents: 8000, nextStep: "DELIVERY" }); // 2 x (3500 + 500)
    const saved = h.writes.find((w) => w.table === whatsappSessions);
    expect((saved?.values as { draftCart: unknown[] }).draftCart).toEqual([
      { productId: BURGER, quantity: 2, notes: "sem cebola", addons: [{ addonId: BACON, quantity: 1 }] },
    ]);
  });

  it("rejeita produto e adicional inexistentes (nunca inventa item)", async () => {
    const bad = "33333333-3333-4333-8333-333333333333";
    const a = (await executeTool(ctx(), "updateCart", { items: [{ productId: bad, quantity: 1 }] })) as { ok: boolean };
    const b = (await executeTool(
      ctx(),
      "updateCart",
      { items: [{ productId: BURGER, quantity: 1, addons: [{ addonId: bad, quantity: 1 }] }] },
    )) as { ok: boolean };
    expect(a.ok).toBe(false);
    expect(b.ok).toBe(false);
    expect(h.writes.find((w) => w.table === whatsappSessions)).toBeUndefined();
  });

  it("observação geral vale para os itens sem observação própria", async () => {
    await executeTool(ctx(), "updateCart", {
      items: [
        { productId: BURGER, quantity: 1 },
        { productId: BURGER, quantity: 1, notes: "ao ponto" },
      ],
      notes: "troco para 50",
    });
    const saved = h.writes.find((w) => w.table === whatsappSessions);
    expect((saved?.values as { draftCart: { notes: string }[] }).draftCart.map((i) => i.notes)).toEqual(["troco para 50", "ao ponto"]);
  });

  it("carrinho vazio é recusado", async () => {
    expect(await executeTool(ctx(), "updateCart", { items: [] })).toMatchObject({ ok: false });
  });
});

describe("setDeliveryAndPayment (estado explícito na sessão)", () => {
  const savedWrite = () => h.writes.find((w) => w.op === "insert" && w.table === whatsappSessions);
  const cartRow = (over: Record<string, unknown> = {}) => ({
    phone: PHONE,
    customerId: "cu1",
    draftCart: [{ productId: BURGER, quantity: 1, addons: [] }],
    deliveryAddress: null,
    addressConfirmed: false,
    paymentMethod: null,
    ...over,
  });

  it("endereço novo confirmado + pagamento: grava endereço, addressConfirmed e paymentMethod e devolve o total oficial", async () => {
    h.rows.set(customers, [{ id: "cu1", name: "Maria", phone: "43999999999" }]);
    h.rows.set(whatsappSessions, [cartRow()]);
    const out = (await executeTool(ctx(), "setDeliveryAndPayment", {
      deliveryType: "DELIVERY",
      address: { street: "Rua A", number: "10" },
      addressConfirmed: true,
      paymentMethod: "PIX",
    })) as { ok: boolean; nextStep: string; pricing: { subtotalCents: number; totalFormatted: string } };
    expect(out).toMatchObject({ ok: true, nextStep: "CHECKOUT", pricing: { subtotalCents: 3500 } });
    expect(savedWrite()?.values).toMatchObject({ addressConfirmed: true, paymentMethod: "PIX" });
    expect((savedWrite()?.values as { deliveryAddress: { street: string } }).deliveryAddress.street).toBe("Rua A");
  });

  it("cliente cadastrado confirma o endereço salvo: usa customer.defaultAddress sem o modelo informar o endereço", async () => {
    h.rows.set(customers, [{ id: "cu1", name: "João", phone: "43999999999" }]);
    h.rows.set(orders, [
      { id: "o1", addressSnapshot: { street: "Rua Salva", number: "77", complement: null, reference: null, neighborhood: "Zona 07", district: "Zona 07" } },
    ]);
    h.rows.set(whatsappSessions, [cartRow()]);
    const out = await executeTool(ctx(), "setDeliveryAndPayment", { deliveryType: "DELIVERY", addressConfirmed: true });
    expect(out).toMatchObject({ ok: true, nextStep: "CHECKOUT" });
    expect((savedWrite()?.values as { deliveryAddress: { street: string; number: string } }).deliveryAddress).toMatchObject({
      street: "Rua Salva",
      number: "77",
    });
  });

  it("retirada: sem endereço, já resolvida (addressConfirmed true)", async () => {
    h.rows.set(customers, [{ id: "cu1", name: "Maria", phone: "43999999999" }]);
    h.rows.set(whatsappSessions, [cartRow()]);
    const out = await executeTool(ctx(), "setDeliveryAndPayment", { deliveryType: "PICKUP", addressConfirmed: false, paymentMethod: "CASH" });
    expect(out).toMatchObject({ ok: true, deliveryType: "PICKUP", addressConfirmed: true, nextStep: "CHECKOUT" });
    expect(savedWrite()?.values).toMatchObject({ deliveryAddress: null, addressConfirmed: true, paymentMethod: "CASH" });
  });

  it("entrega sem endereço (e sem endereço salvo) é recusada", async () => {
    h.rows.set(customers, [{ id: "cu1", name: "Maria", phone: "43999999999" }]);
    h.rows.set(whatsappSessions, [cartRow()]);
    const out = await executeTool(ctx(), "setDeliveryAndPayment", { deliveryType: "DELIVERY", addressConfirmed: true });
    expect(out).toMatchObject({ ok: false });
    expect(savedWrite()).toBeUndefined();
  });

  it("cliente novo sem nome: pede o nome e não grava nada", async () => {
    h.rows.set(customers, []);
    const out = (await executeTool(ctx(), "setDeliveryAndPayment", { deliveryType: "PICKUP", addressConfirmed: true })) as { ok: boolean; error: string };
    expect(out.ok).toBe(false);
    expect(out.error).toMatch(/nome/i);
  });

  it("CPF informado é validado e salvo no cadastro", async () => {
    h.rows.set(customers, [{ id: "cu1", name: "Maria", phone: "43999999999" }]);
    h.rows.set(whatsappSessions, [cartRow()]);
    const bad = await executeTool(ctx(), "setDeliveryAndPayment", { deliveryType: "PICKUP", addressConfirmed: true, documentNumber: "111" });
    expect(bad).toMatchObject({ ok: false });
    await executeTool(ctx(), "setDeliveryAndPayment", { deliveryType: "PICKUP", addressConfirmed: true, documentNumber: "529.982.247-25" });
    expect(h.writes.find((w) => w.op === "update" && w.table === customers)?.set).toMatchObject({ documentNumber: "52998224725" });
  });
});

describe("finalizeOrderAndCheckout (disparado só pelo backend)", () => {
  it("o fechamento NÃO é tool do modelo (chat só envia o Cardápio Rápido; carrinho/endereço/pagamento saem do chat)", () => {
    const names = TOOL_DECLARATIONS.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["getDraftCart", "sendQuickMenu"]));
    for (const gone of ["finalizeOrderAndCheckout", "saveDraftOrder", "updateCart", "setDeliveryAndPayment"]) {
      expect(names).not.toContain(gone);
    }
  });

  const sessionWithDraft = (over: Record<string, unknown> = {}) => {
    h.rows.set(whatsappSessions, [
      {
        phone: PHONE,
        customerId: "cu1",
        draftCart: [{ productId: BURGER, quantity: 1, addons: [] }],
        deliveryAddress: null, // retirada
        addressConfirmed: true,
        paymentMethod: null,
        ...over,
      },
    ]);
    h.rows.set(customers, [{ id: "cu1", name: "Maria", phone: "43999999999", email: null, asaasCustomerId: null }]);
  };

  it("fechamento: um único botão 'Ir para pagamento' (página de pagamento), sem código Pix no chat", async () => {
    sessionWithDraft();
    const c = ctx();
    const out = await finalizeOrderAndCheckout(c, { paymentMethod: "PIX" });
    expect(out).toMatchObject({ ok: true, paymentMethod: "PIX", deliveryType: "PICKUP" });
    expect(c.cta?.buttonText).toBe("Ir para pagamento");
    expect(c.cta?.bodyText).toMatch(/Pedido #\d+ anotado!.*Total/);
    expect(c.cta?.url).toBe((out as { checkoutUrl: string }).checkoutUrl);
    expect(c.afterReply).toHaveLength(0);
    expect(pix.fn).not.toHaveBeenCalled(); // a cobrança é criada na página, não aqui
  });

  it("ao finalizar, isola a sessão: sessionStartedAt novo, carrinho vazio, endereço/pagamento limpos, IDLE", async () => {
    sessionWithDraft();
    const before = Date.now();
    await finalizeOrderAndCheckout(ctx(), { paymentMethod: "PIX" });
    const claim = h.writes.find((w) => w.op === "update" && w.table === whatsappSessions && "draftCart" in (w.set as object));
    expect(claim?.set).toMatchObject({ draftCart: [], addressConfirmed: false, paymentMethod: null, state: "IDLE" });
    expect((claim?.set as { sessionStartedAt: Date }).sessionStartedAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it("pagamento offline (dinheiro/maquininha) só quando permitido; sem allowOffline cai no online (Pix)", async () => {
    sessionWithDraft({ paymentMethod: "CASH" });
    expect(await finalizeOrderAndCheckout(ctx(), {})).toMatchObject({ ok: true, paymentMethod: "PIX" });
    sessionWithDraft({ paymentMethod: "CASH" });
    expect(await finalizeOrderAndCheckout(ctx(), { allowOffline: true })).toMatchObject({
      ok: true,
      paymentMethod: "CASH",
      offline: true,
    });
  });

  it("sem forma de pagamento: Pix é o padrão inicial e o cliente troca na página de pagamento", async () => {
    sessionWithDraft();
    expect(await finalizeOrderAndCheckout(ctx(), {})).toMatchObject({ ok: true, paymentMethod: "PIX" });
  });

  it("sem CPF: o documento é pedido na página de pagamento, então o pedido já é criado", async () => {
    sessionWithDraft();
    const out = await finalizeOrderAndCheckout(ctx(), { paymentMethod: "PIX" });
    expect(out).toMatchObject({ ok: true });
    expect(out).not.toHaveProperty("needsDocument");
    expect(pix.fn).not.toHaveBeenCalled();
  });

  it("Cartão: mesmo botão 'Ir para pagamento' para /pedido/{id}/pagamento?token=... (token ORDER_PAYMENT de 2 h)", async () => {
    sessionWithDraft();
    const c = ctx();
    const out = await finalizeOrderAndCheckout(c, { paymentMethod: "CREDIT_CARD" });
    expect(out).toMatchObject({ ok: true, paymentMethod: "CREDIT_CARD" });
    expect(c.cta?.buttonText).toBe("Ir para pagamento");
    const m = c.cta?.url.match(/^https:\/\/app\.test\/pedido\/([0-9a-f-]{36})\/pagamento\?token=([^&]+)$/);
    expect(m).not.toBeNull();
    expect(verifyWhatsAppToken(decodeURIComponent(m![2]))).toEqual({ phone: PHONE, purpose: "ORDER_PAYMENT", orderId: m![1] });
    expect(c.cta?.appendUrlToBody).toBeFalsy();
  });

  it("URL de checkout: sem NEXT_PUBLIC_APP_URL usa o domínio canônico; barra final e esquema ausente são normalizados; sempre com token", () => {
    const id = "33333333-3333-4333-8333-333333333333";
    const want = `https://www.passaporteburguer.com.br/pedido/${id}/pagamento?token=`;
    delete process.env.NEXT_PUBLIC_APP_URL;
    expect(checkoutUrl(id, PHONE).startsWith(want)).toBe(true);
    process.env.NEXT_PUBLIC_APP_URL = "https://www.passaporteburguer.com.br/";
    expect(checkoutUrl(id, PHONE).startsWith(want)).toBe(true);
    process.env.NEXT_PUBLIC_APP_URL = "www.passaporteburguer.com.br";
    expect(checkoutUrl(id, PHONE).startsWith(want)).toBe(true);
    expect(checkoutUrl(id, PHONE)).not.toContain("undefined");
  });

  it("sem rascunho não cria pedido", async () => {
    h.rows.set(whatsappSessions, [{ phone: PHONE, draftCart: [], customerId: null }]);
    expect(await finalizeOrderAndCheckout(ctx(), { paymentMethod: "CASH" })).toMatchObject({ ok: false });
  });
});

describe("requestHumanHandoff", () => {
  it("pausa o bot por 30 min e registra o HANDOFF (sem mandar WhatsApp)", async () => {
    const before = Date.now();
    const out = (await executeTool(ctx(), "requestHumanHandoff", { reason: "reclamação" })) as { pausedUntil: string };
    const delta = new Date(out.pausedUntil).getTime() - before;
    expect(delta).toBeGreaterThan(29 * 60_000);
    expect(delta).toBeLessThan(31 * 60_000);
    expect(wa.text).not.toHaveBeenCalled();
  });
});

/* ---------------------------------------------------------------------- */

describe("multimodal: buildUserParts", () => {
  it("texto e interactive viram texto; áudio vira inlineData audio/ogg", async () => {
    const download = vi.fn().mockResolvedValue({ buffer: Buffer.from("OGG"), mimeType: "audio/ogg; codecs=opus" });
    const parts = await buildUserParts(
      [
        msg({ content: "quero um burger" }),
        msg({ wamid: "w2", mediaType: "interactive", content: "Sim" }),
        msg({ wamid: "w4", mediaType: "audio", content: "[áudio]", mediaId: "m1" }),
      ],
      download,
    );
    expect(download).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledWith("m1");
    expect(parts.map((p) => p.text).filter(Boolean)).toEqual(expect.arrayContaining(["quero um burger", "Sim"]));
    expect(parts.at(-1)?.inlineData).toEqual({ mimeType: "audio/ogg", data: Buffer.from("OGG").toString("base64") });
  });

  it("figurinha: baixa o webp e envia como imagem multimodal (sem texto fixo de 'reação positiva')", async () => {
    const download = vi.fn().mockResolvedValue({ buffer: Buffer.from("WEBP"), mimeType: "image/webp" });
    const parts = await buildUserParts(
      [msg({ mediaType: "sticker", content: "[Cliente enviou uma figurinha]", mediaId: "st1" })],
      download,
    );
    expect(download).toHaveBeenCalledWith("st1");
    expect(parts).toEqual([
      { text: "[Figurinha do cliente]" },
      { inlineData: { mimeType: "image/webp", data: Buffer.from("WEBP").toString("base64") } },
    ]);
    expect(JSON.stringify(parts)).not.toMatch(/positiva/);
  });

  it("figurinha com falha no download: texto neutro, sem derrubar nem presumir sentimento", async () => {
    const parts = await buildUserParts(
      [msg({ mediaType: "sticker", content: "[Cliente enviou uma figurinha]", mediaId: "st1" })],
      vi.fn().mockRejectedValue(new Error("x")),
    );
    expect(parts).toEqual([{ text: "[Cliente enviou uma figurinha]" }]);
  });

  it("reação (sem mídia) vai como texto, sem download", async () => {
    const download = vi.fn();
    const parts = await buildUserParts([msg({ mediaType: "sticker", content: "[Cliente reagiu com 👍]" })], download);
    expect(download).not.toHaveBeenCalled();
    expect(parts).toEqual([{ text: "[Cliente reagiu com 👍]" }]);
  });

  it("imagem vai inline; falha no download vira pedido de reenvio, sem derrubar", async () => {
    const ok = await buildUserParts(
      [msg({ mediaType: "image", content: "[imagem]", mediaId: "i1" })],
      vi.fn().mockResolvedValue({ buffer: Buffer.from("x"), mimeType: "image/jpeg" }),
    );
    expect(ok.at(-1)?.inlineData?.mimeType).toBe("image/jpeg");
    const fail = await buildUserParts(
      [msg({ mediaType: "audio", content: "[áudio]", mediaId: "m1" })],
      vi.fn().mockRejectedValue(new Error("x")),
    );
    expect(fail[0].text).toMatch(/reenviar/);
  });
});

describe("runBotTurn (Gemini mockado)", () => {
  /* Relógio fixo ao meio-dia de Brasília: `minutesAgo(30)` nunca cruza a meia-noite (o teste falhava entre 00:00 e 00:30). */
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-10T15:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const modelCall = (name: string, args: Record<string, unknown> = {}): GeminiContent => ({
    role: "model",
    parts: [{ functionCall: { name, args } }],
  });
  const modelText = (text: string): GeminiContent => ({ role: "model", parts: [{ text }] });
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

  function deps(script: GeminiContent[]) {
    const requests: GeminiRequest[] = [];
    const sent: string[] = [];
    const ctas: { body: string; button: string; url: string }[] = [];
    const d: AgentDeps = {
      generate: async (req) => {
        requests.push(JSON.parse(JSON.stringify(req)));
        return script.shift() ?? null;
      },
      runTool: executeTool,
      sendText: async (_to, t) => {
        sent.push(t);
      },
      sendCta: async (_to, body, button, url) => {
        ctas.push({ body, button, url });
      },
      download: vi.fn().mockResolvedValue({ buffer: Buffer.from("a"), mimeType: "audio/ogg" }),
    };
    return { d, requests, sent, ctas };
  }

  it("escalateToHuman: nada é enviado ao cliente, o bot pausa até o fim do dia e deixa o HANDOFF para o painel", async () => {
    const { d, sent, ctas } = deps([modelCall("escalateToHuman", { reason: "insiste em pedir pelo chat" })]);
    expect(await runBotTurn(PHONE, [msg({ content: "quero um mexico sem cebola" })], d)).toBe(true);
    expect(sent).toEqual([]);
    expect(ctas).toEqual([]);
    const pause = h.writes.find((w) => w.table === whatsappSessions && (w.values as { botPausedUntil?: Date }).botPausedUntil);
    const until = (pause?.values as { botPausedUntil: Date }).botPausedUntil;
    expect(until.getTime()).toBeGreaterThan(Date.now());
    expect(until.getTime() - Date.now()).toBeLessThanOrEqual(24 * 3_600_000);
    const handoff = h.writes.find((w) => w.table === whatsappMessages && String((w.values as { content?: string }).content).startsWith("HANDOFF"));
    expect(handoff).toBeTruthy();
  });

  it("pedido pelo chat: a IA só envia o botão do Cardápio Rápido, com o texto padrão curto", async () => {
    const { d, sent, ctas } = deps([modelCall("sendQuickMenu", { messageText: "É rapidinho pelo cardápio 👇" })]);
    await runBotTurn(PHONE, [msg({ content: "quero um mexico" })], d);
    expect(sent).toEqual([]);
    expect(ctas).toHaveLength(1);
    expect(ctas[0].button).toBe("Cardápio Rápido");
    expect(ctas[0].body.length).toBeLessThan(120);
  });

  it("ferramenta escrita como texto: sai UMA mensagem limpa com o botão, sem código", async () => {
    const { d, sent, ctas } = deps([
      modelText("Dá para tirar a cebola nas observações.\n\n<function=sendQuickMenu{messageText:Toca aqui embaixo 👇}>"),
    ]);
    await runBotTurn(PHONE, [msg({ content: "tem como tirar a cebola?" })], d);
    expect(sent).toEqual([]);
    expect(ctas).toHaveLength(1);
    expect(ctas[0].button).toBe("Cardápio Rápido");
    expect(ctas[0].body).toBe("Dá para tirar a cebola nas observações.\n\nToca aqui embaixo 👇");
  });

  it("ferramenta com efeito escrita como texto: não executa, pede para refazer", async () => {
    const { d, requests, sent } = deps([modelText('<function=cancelUnpaidOrder{reason:"x"}>'), modelText("Pode me confirmar se quer cancelar?")]);
    await runBotTurn(PHONE, [msg({ content: "acho que vou desistir" })], d);
    expect(requests).toHaveLength(2);
    expect(sent).toEqual(["Pode me confirmar se quer cancelar?"]);
  });

  it("o filtro de código conhece todas as ferramentas declaradas ao modelo", () => {
    for (const tool of TOOL_DECLARATIONS) expect(TOOL_NAMES).toContain(tool.name);
  });

  it("não está entendendo: se a resposta repete uma das últimas, para de responder hoje e avisa o painel", async () => {
    const frase = "Não consegui entender direitinho o que você quer, pode explicar de outro jeito?";
    h.rows.set(whatsappMessages, [
      { role: "assistant", content: frase, createdAt: minutesAgo(1), wamid: null, phone: PHONE },
    ]);
    const { d, sent } = deps([modelText(frase)]);
    expect(await runBotTurn(PHONE, [msg({ content: "aaa" })], d)).toBe(true);
    expect(sent).toEqual([]);
    expect(h.writes.some((w) => w.table === whatsappMessages && String((w.values as { content?: string }).content).startsWith("HANDOFF"))).toBe(true);
  });

  describe("personalidade da loja", () => {
    const persona = (emojis: string, tone = "HAPPY") => ({ style: "OBJECTIVE", tone, emojis, advanced: { enabled: false, traits: "", quirks: "", humor: "", principles: "" } });

    it("emojis = Não usar: nada do que sai para o cliente leva emoji (texto da IA)", async () => {
      h.persona = persona("NONE");
      const { d, sent } = deps([modelText("Claro! 😄 Posso ajudar com o cardápio 🍔")]);
      await runBotTurn(PHONE, [msg({ content: "qual o horário?" })], d);
      expect(sent).toEqual(["Claro! Posso ajudar com o cardápio"]);
    });

    it("emojis = Não usar: o botão do cardápio também sai sem emoji, mas o histórico guarda o texto original", async () => {
      h.persona = persona("NONE");
      const { d, ctas } = deps([modelCall("sendQuickMenu", { messageText: "x" })]);
      await runBotTurn(PHONE, [msg({ content: "manda o cardápio" })], d);
      expect(ctas).toHaveLength(1);
      expect(ctas[0].body).not.toMatch(/\p{Extended_Pictographic}/u);
      const saved = h.writes.find((w) => w.op === "insert" && w.table === whatsappMessages);
      expect(String((saved?.values as { content?: string }).content)).toContain("👇"); // o original fica no histórico
    });

    it("emojis moderado (padrão): a IA fica com 1 por mensagem; sem personalidade configurada nada muda", async () => {
      h.persona = persona("MODERATE");
      const { d, sent } = deps([modelText("Oi! 😄 Tudo bem? 🍔")]);
      await runBotTurn(PHONE, [msg({ content: "qual o horário?" })], d);
      expect(sent.join(" ")).toContain("😄");
      expect(sent.join(" ")).not.toContain("🍔");
    });

    it("o tom escolhido e a personalidade avançada chegam ao prompt da IA", async () => {
      h.persona = { ...persona("ALWAYS", "FORMAL"), advanced: { enabled: true, traits: "paciente", quirks: "", humor: "", principles: "" } };
      const { d, requests } = deps([modelText("Pois não.")]);
      await runBotTurn(PHONE, [msg({ content: "qual o horário?" })], d);
      expect(requests[0].systemInstruction).toContain("Tom formal e respeitoso");
      expect(requests[0].systemInstruction).toContain("Use emojis na maioria das mensagens");
      expect(requests[0].systemInstruction).toContain("- Características: paciente");
    });
  });

  describe("insistência em pedir pelo chat com o link já enviado", () => {
    const button = { role: "assistant", content: MENU_BUTTON_BODY, createdAt: minutesAgo(6), wamid: null, phone: PHONE };
    const reminder = { role: "assistant", content: MENU_REMINDER_REPLIES[0], createdAt: minutesAgo(3), wamid: null, phone: PHONE };
    const insistir = () => [modelCall("sendQuickMenu", { messageText: "Abre o cardápio 👇" })];

    it("1ª insistência: só lembra do link em texto, sem pausar o bot", async () => {
      h.rows.set(whatsappMessages, [button]);
      const { d, sent, ctas } = deps(insistir());
      expect(await runBotTurn(PHONE, [msg({ content: "quero pedir aqui mesmo" })], d)).toBe(true);
      expect(ctas).toEqual([]);
      expect(sent).toHaveLength(1);
      expect(MENU_REMINDER_REPLIES).toContain(sent[0]);
      expect(h.writes.some((w) => w.table === whatsappSessions && (w.values as { botPausedUntil?: Date }).botPausedUntil)).toBe(false);
    });

    it("2ª insistência: avisa que uma atendente vai ajudar, pausa por 30 min e deixa o HANDOFF para o painel", async () => {
      h.rows.set(whatsappMessages, [button, reminder]);
      const { d, sent, ctas } = deps(insistir());
      expect(await runBotTurn(PHONE, [msg({ content: "não, quero pedir por aqui" })], d)).toBe(true);
      expect(ctas).toEqual([]);
      expect(sent).toEqual([INSIST_HANDOFF_REPLY]);
      const pause = h.writes.find((w) => w.table === whatsappSessions && (w.values as { botPausedUntil?: Date }).botPausedUntil);
      const minutes = ((pause?.values as { botPausedUntil: Date }).botPausedUntil.getTime() - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(29);
      expect(minutes).toBeLessThanOrEqual(30);
      expect(h.writes.some((w) => w.table === whatsappMessages && String((w.values as { content?: string }).content).startsWith("HANDOFF"))).toBe(true);
    });
  });

  it("Cliente Novo: contexto vem no systemInstruction (sem round-trip de tool) e a resposta é enviada", async () => {
    h.rows.set(customers, []);
    const { d, requests, sent } = deps([modelText("Bem-vindo ao Passaporte Burguer!")]);
    await runBotTurn(PHONE, [msg()], d);
    expect(requests).toHaveLength(1); // uma única chamada ao Gemini
    expect(requests[0].systemInstruction).toContain('"isRegistered":false');
    expect(sent).toEqual(["Bem-vindo ao Passaporte Burguer!"]);
  });

  it("Cliente Cadastrado: nome, último pedido, cardápio e sessão já vão no systemInstruction", async () => {
    h.rows.set(customers, [{ id: "c1", name: "João Pedro", phone: "43999999999", documentNumber: "52998224725" }]);
    h.rows.set(orders, [{ id: "o1", addressSnapshot: null }]);
    h.rows.set(orderItems, [{ productId: BURGER, productNameSnapshot: "Nova York", quantity: 1, addonsSnapshot: [] }]);
    h.rows.set(whatsappSessions, [
      { phone: PHONE, state: "CONFIRMING_ORDER", draftCart: null, deliveryAddress: null, addressConfirmed: true },
    ]);
    const { d, requests, sent } = deps([modelText("Fala, João!")]);
    await runBotTurn(PHONE, [msg()], d);
    expect(requests).toHaveLength(1);
    const sys = requests[0].systemInstruction;
    expect(sys).toContain('"firstName":"João"');
    expect(sys).toContain('"hasDocument":true');
    expect(sys).not.toContain("52998224725"); // CPF nunca vai ao modelo
    expect(sys).toContain("Nova York");
    expect(sys).not.toContain("sessionStartedAt");
    expect(sent).toEqual(["Fala, João!"]);
  });

  it("greetingMode no systemInstruction: FIRST_TODAY, IN_CONVERSATION e RETURNING_TODAY", async () => {
    // Sem mensagens anteriores: primeira do dia (cumprimento pelo horário de Brasília).
    const first = deps([modelText("Fala!")]);
    await runBotTurn(PHONE, [msg()], first.d);
    expect(first.requests[0].systemInstruction).toContain("greetingMode = FIRST_TODAY");
    expect(first.requests[0].systemInstruction).toMatch(/Bom dia|Boa tarde|Boa noite/);

    // Mensagens na sessão atual: em conversa, sem cumprimentar.
    h.rows.set(whatsappMessages, [
      { role: "assistant", content: "Fala!", createdAt: minutesAgo(10) },
      { role: "user", content: "oi", createdAt: minutesAgo(11) },
    ]);
    const next = deps([modelText("Beleza.")]);
    await runBotTurn(PHONE, [msg({ wamid: "w2" })], next.d);
    expect(next.requests[0].systemInstruction).toContain("greetingMode = IN_CONVERSATION");
    expect(next.requests[0].systemInstruction).toContain("NÃO cumprimente");

    // Última mensagem há 7 h: novo dia de atendimento.
    h.rows.set(whatsappMessages, [{ role: "assistant", content: "Fala!", createdAt: minutesAgo(7 * 60) }]);
    const later = deps([modelText("Boa noite!")]);
    await runBotTurn(PHONE, [msg({ wamid: "w3" })], later.d);
    expect(later.requests[0].systemInstruction).toContain("greetingMode = FIRST_TODAY");

    // Conversou há pouco, o atendimento foi encerrado (sessão nova, 0 mensagens nela) e o cliente volta.
    h.rows.set(whatsappMessages, [{ role: "assistant", content: "Boa refeição!", createdAt: minutesAgo(30) }]);
    h.rows.set(whatsappSessions, [
      { phone: PHONE, state: "IDLE", draftCart: [], deliveryAddress: null, addressConfirmed: false, paymentMethod: null, sessionStartedAt: minutesAgo(29) },
    ]);
    const back = deps([modelText("Show, o que vai ser?")]);
    await runBotTurn(PHONE, [msg({ wamid: "w4" })], back.d);
    expect(back.requests[0].systemInstruction).toContain("greetingMode = RETURNING_TODAY");
    expect(back.requests[0].systemInstruction).toMatch(/sem repetir Boa tarde\/Boa noite/i);
  });

  it("isolamento: pedido concluído (sessionStartedAt) não contamina o histórico do novo pedido", async () => {
    h.rows.set(whatsappSessions, [
      { phone: PHONE, state: "IDLE", draftCart: [], deliveryAddress: null, addressConfirmed: false, paymentMethod: null, sessionStartedAt: minutesAgo(30) },
    ]);
    h.rows.set(whatsappMessages, [
      { role: "user", content: "quero um combo família", createdAt: minutesAgo(125) },
      { role: "assistant", content: "Anotado: combo família", createdAt: minutesAgo(124) },
      { role: "assistant", content: "Pedido #101 confirmado", createdAt: minutesAgo(31) },
      { role: "user", content: "quero uma batata", createdAt: minutesAgo(20) },
      { role: "assistant", content: "Batata anotada", createdAt: minutesAgo(19) },
    ]);
    const { d, requests } = deps([modelText("Pra entrega ou retirada?")]);
    await runBotTurn(PHONE, [msg({ wamid: "w9", content: "mais um refri" })], d);
    const sent = JSON.stringify(requests[0].contents);
    expect(sent).not.toContain("combo família");
    expect(sent).not.toContain("Pedido #101");
    expect(sent).toContain("quero uma batata");
    expect(sent).toContain("mais um refri");
  });

  it("system prompt: identidade natural, proibições, sem link e pedido só pelo Cardápio Rápido", async () => {
    const { d, requests } = deps([modelText("Opa, bem-vindo!")]);
    await runBotTurn(PHONE, [msg()], d);
    const sys = requests[0].systemInstruction;
    expect(sys).toMatch(/Você é a Malu, atendente da loja/); // loja não carregada: texto neutro, nunca a marca de outra loja
    expect(sys).not.toMatch(/Passaporte|Maringá/);
    expect(sys).not.toContain("https://app.test"); // a IA não conhece nenhuma URL
    expect(sys).toMatch(/1 a 2 frases/i);
    expect(sys).toMatch(/1 emoji/i);
    // O chat não monta pedido: itens, endereço, CPF e pagamento ficam no Cardápio Rápido.
    expect(sys).toMatch(/NÃO anota itens, NÃO pede endereço[^\n]*forma de pagamento pelo chat/);
    expect(sys).toMatch(/NUNCA escreva URL/i);
    expect(sys).toMatch(/PROIBIDO:[^\n]*Fique à vontade[^\n]*Bora embarcar nessa/);
    expect(sys).toMatch(/PROIBIDO mencionar falha técnica[^\n]*deu erro/);
    expect(sys).toMatch(/NÃO adicione itens, combos/);
    expect(sys).toContain("greetingMode");
    expect(sys).toContain("PEDIDO SÓ PELO CARDÁPIO RÁPIDO");
  });

  it("system prompt: persona humana e regras do Cardápio Rápido (só quando pedem; saudação é só conversa)", async () => {
    const { d, requests } = deps([modelText("Opa, bem-vindo!")]);
    await runBotTurn(PHONE, [msg()], d);
    const sys = requests[0].systemInstruction;
    expect(sys).toMatch(/Você é a Malu, atendente da loja/);
    expect(sys).toContain("DADOS OPERACIONAIS AGORA");
    expect(sys).toMatch(/Status da loja: /);
    // Saudação / pergunta aberta: nada de botão.
    expect(sys).toMatch(/Saudação pura[^\n]*NÃO aciona sendQuickMenu/);
    // Quando chamar.
    expect(sys).toMatch(/Cliente quer FAZER o pedido[^\n]*chame sendQuickMenu e, em messageText/);
    expect(sys).toMatch(/messageText/);
    // Tom: sem robô, sem bullets em pergunta simples, sem empurrar link.
    expect(sys).toMatch(/PROIBIDO: "Como posso ajudar\?", "Para prosseguir[^\n]*Selecione uma opção/);
    expect(sys).toMatch(/bullet/i);
    expect(sys).not.toContain("Escolhe teu lanche por aqui");
  });

  it("a resposta da IA nunca leva link: Markdown e URLs alucinadas são removidos antes do envio", async () => {
    const { d, sent } = deps([modelText("Escolhe no [Cardápio](https://app.menu-rapido.com/x) ou em www.site.com/menu, tá?")]);
    await runBotTurn(PHONE, [msg()], d);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toBe("Escolhe no Cardápio ou em, tá?");
    expect(sent[0]).not.toMatch(/https?:|www\.|\]\(/);
  });

  it("RETURNING_TODAY: não corta a resposta do modelo (ele já foi instruído a não repetir o Boa tarde/noite)", async () => {
    h.rows.set(whatsappMessages, [{ role: "assistant", content: "Boa refeição!", createdAt: minutesAgo(30) }]);
    h.rows.set(whatsappSessions, [
      { phone: PHONE, state: "IDLE", draftCart: [], deliveryAddress: null, addressConfirmed: false, paymentMethod: null, sessionStartedAt: minutesAgo(29) },
    ]);
    const { d, sent } = deps([modelText("Opa, bora de novo! O que vai ser?")]);
    await runBotTurn(PHONE, [msg()], d);
    expect(sent).toEqual(["Opa, bora de novo! O que vai ser?"]);
  });

  it("IN_CONVERSATION: só 'Bom dia/Boa tarde/Boa noite' repetido é cortado; expressões naturais ficam", async () => {
    h.rows.set(whatsappMessages, [{ role: "assistant", content: "Anotado!", createdAt: minutesAgo(5) }]);
    const a = deps([modelText("Boa noite, Joao! Qual o endereço?")]);
    await runBotTurn(PHONE, [msg()], a.d);
    expect(a.sent).toEqual(["Qual o endereço?"]);

    for (const text of ["Show! Qual o endereço?", "Fechado! Qual o endereço?", "Perfeito! Qual o endereço?", "Beleza! Qual o endereço?"]) {
      const b = deps([modelText(text)]);
      await runBotTurn(PHONE, [msg({ wamid: "w2" })], b.d);
      expect(b.sent).toEqual([text]);
    }
  });

  it("FIRST_TODAY: a saudação é mantida", async () => {
    const { d, sent } = deps([modelText("Boa noite, Joao! Qual lanche vai ser?")]);
    await runBotTurn(PHONE, [msg()], d);
    expect(sent).toEqual(["Boa noite, Joao! Qual lanche vai ser?"]);
  });

  it("áudio chega ao Gemini como inlineData audio/ogg", async () => {
    const { d, requests } = deps([modelText("Anotado!")]);
    await runBotTurn(PHONE, [msg({ mediaType: "audio", content: "[áudio]", mediaId: "m1" })], d);
    const parts = requests[0].contents.at(-1)!.parts;
    expect(parts.some((p) => p.inlineData?.mimeType === "audio/ogg")).toBe(true);
  });

  it("figurinha chega ao Gemini como imagem webp para a IA ler o sentimento", async () => {
    const { d, requests } = deps([modelText("Tudo certo, o que faltou?")]);
    d.download = vi.fn().mockResolvedValue({ buffer: Buffer.from("W"), mimeType: "image/webp" });
    await runBotTurn(PHONE, [msg({ mediaType: "sticker", content: "[Cliente enviou uma figurinha]", mediaId: "st1" })], d);
    const parts = requests[0].contents.at(-1)!.parts;
    expect(parts.some((p) => p.inlineData?.mimeType === "image/webp")).toBe(true);
  });

  describe("checkout automático (determinístico no backend)", () => {
    const savedAddress = {
      street: "Rua Salva",
      number: "77",
      complement: null,
      reference: null,
      neighborhood: "Zona 07",
      district: "Zona 07",
      deliveryZoneId: "z1",
      latitude: -23.42,
      longitude: -51.94,
      city: "Maringá",
      postalCode: null,
    };
    const cart = [{ productId: BURGER, quantity: 1, addons: [] }];
    const base = { phone: PHONE, customerId: "cu1", state: "CONFIRMING_ORDER", draftCart: cart, sessionStartedAt: new Date(0) };

    function arrange() {
      h.rows.set(customers, [{ id: "cu1", name: "João", phone: "43999999999", email: null, asaasCustomerId: "cus_1" }]);
      h.rows.set(orders, [{ id: "o1", addressSnapshot: savedAddress }]);
      h.rows.set(whatsappSessions, [{ ...base, deliveryAddress: null, addressConfirmed: false, paymentMethod: null }]);
    }
    const ready = () =>
      h.rows.set(whatsappSessions, [{ ...base, deliveryAddress: savedAddress, addressConfirmed: true, paymentMethod: "PIX" }]);
    const orderWrites = () => h.writes.filter((w) => w.table === orders);

    it("o chat não fecha pedido: mesmo com carrinho + endereço + Pix na sessão, a IA só responde (o fechamento é pelo Cardápio Rápido)", async () => {
      ready();
      const { d, sent, ctas, requests } = deps([modelText("Pra fechar é pelo link do cardápio, tá?")]);
      expect(await runBotTurn(PHONE, [msg({ content: "Sim no mesmo endereço" }), msg({ wamid: "w2", content: "E vou pagar no Pix" })], d)).toBe(true);
      expect(requests).toHaveLength(1);
      expect(orderWrites()).toHaveLength(0);
      expect(pix.fn).not.toHaveBeenCalled();
      expect(ctas).toHaveLength(0);
      expect(sent).toEqual(["Pra fechar é pelo link do cardápio, tá?"]);
    });

    it("faltando o pagamento, nada é fechado", async () => {
      arrange(); // paymentMethod null
      const { d, sent } = deps([modelText("Como vai pagar: Pix, cartão ou na entrega?")]);
      await runBotTurn(PHONE, [msg({ content: "sim no mesmo endereço" })], d);
      expect(orderWrites()).toHaveLength(0);
      expect(pix.fn).not.toHaveBeenCalled();
      expect(sent).toEqual(["Como vai pagar: Pix, cartão ou na entrega?"]);
    });





  });

  describe("encerramento do papo", () => {
    it('"Já chegou" / "Valeu" sem pedido em andamento abre uma nova sessão (sessionStartedAt = agora)', async () => {
      const before = Date.now();
      const { d, sent } = deps([modelText("Boa refeição!")]);
      await runBotTurn(PHONE, [msg({ content: "Já chegou, valeu!" })], d);
      expect(sent).toEqual(["Boa refeição!"]);
      const reset = h.writes.find((w) => w.op === "update" && w.table === whatsappSessions);
      expect(reset?.set).toMatchObject({ draftCart: [], addressConfirmed: false, paymentMethod: null, state: "IDLE" });
      expect((reset?.set as { sessionStartedAt: Date }).sessionStartedAt.getTime()).toBeGreaterThanOrEqual(before);
    });

    it("com pedido em montagem não zera a sessão", async () => {
      h.rows.set(whatsappSessions, [
        { phone: PHONE, state: "CONFIRMING_ORDER", draftCart: [{ productId: BURGER, quantity: 1 }], deliveryAddress: null, addressConfirmed: false, paymentMethod: null },
      ]);
      const { d } = deps([modelText("Beleza, falta o endereço.")]);
      await runBotTurn(PHONE, [msg({ content: "valeu" })], d);
      expect(h.writes.find((w) => w.op === "update" && w.table === whatsappSessions)).toBeUndefined();
    });
  });

  it("botão (Cardápio Rápido): uma mensagem só, com o texto da IA no corpo e sem segunda volta ao modelo", async () => {
    const body = "Claro, João! Abre aqui pra escolher seus lanches e adicionais 👇";
    const { d, sent, ctas, requests } = deps([
      modelCall("sendQuickMenu", { messageText: body }),
      modelText("Aqui está o cardápio! Escolha o que quiser."), // 2ª mensagem redundante: nem é pedida
    ]);
    expect(await runBotTurn(PHONE, [msg({ content: "me mostra o que tem de lanche" })], d)).toBe(true);
    expect(requests).toHaveLength(1);
    expect(sent).toEqual([]);
    expect(ctas).toHaveLength(1);
    expect(ctas[0].body).toBe(body);
    expect(ctas[0].button).toBe("Cardápio Rápido");
    expect(ctas[0].url).toMatch(/^https:\/\/app\.test\/cardapio-rapido\?token=/);
    // O que o cliente recebeu é o que fica no histórico, com a marca de que o botão saiu.
    const saved = h.writes.find((w) => w.op === "insert" && w.table === whatsappMessages);
    expect(saved?.values).toMatchObject({ role: "assistant", content: `${body}\n${MENU_SENT_MARKER}` });
  });

  it("botão: texto da IA com valor inventado não sai; vai o texto reserva", async () => {
    const { d, ctas } = deps([modelCall("sendQuickMenu", { messageText: "Combo por R$ 9,99 👇" })]);
    expect(await runBotTurn(PHONE, [msg({ content: "tem combo barato?" })], d)).toBe(true);
    expect(ctas.map((c) => c.body)).toEqual([MENU_BUTTON_BODY]);
  });

  it("botão: messageText com link/Markdown nunca chega ao cliente", async () => {
    const { d, ctas } = deps([modelCall("sendQuickMenu", { messageText: "Abre o [cardápio](https://app.menu-rapido.com/abc) 👇" })]);
    await runBotTurn(PHONE, [msg({ content: "me vê as opções" })], d);
    expect(ctas[0].body).toBe("Abre o cardápio 👇");
    expect(ctas[0].body).not.toMatch(/https?:|\]\(/);
  });

  it("botão sem messageText válido: nada de texto fixo; a IA recebe o erro e responde em texto", async () => {
    const { d, sent, ctas, requests } = deps([
      modelCall("sendQuickMenu", {}),
      modelText("Já te mando as opções, um instante."),
    ]);
    await runBotTurn(PHONE, [msg({ content: "manda o cardápio" })], d);
    expect(ctas).toHaveLength(0);
    expect(sent).toEqual(["Já te mando as opções, um instante."]);
    expect(JSON.stringify(requests)).not.toContain("Escolhe teu lanche por aqui");
  });

  it("botão recusado pela Meta: cai para texto com o link (a resposta não se perde)", async () => {
    const { d, sent } = deps([modelCall("sendQuickMenu", { messageText: "Escolhe aqui 👇" }), modelText("ok")]);
    d.sendCta = async () => {
      throw new Error("meta recusou");
    };
    expect(await runBotTurn(PHONE, [msg({ content: "quero escolher" })], d)).toBe(true);
    expect(sent[0]).toContain("Escolhe aqui");
    expect(sent[0]).toMatch(/cardapio-rapido/);
  });

  it.each(["Oi", "Bom dia, tudo bem?", "Estão abertos?"])(
    "saudação/pergunta aberta (%s): resposta só em texto, sem botão do cardápio",
    async (text) => {
      h.rows.set(customers, [{ id: "c1", name: "João Pedro", phone: "43999999999" }]);
      const { d, sent, ctas } = deps([modelText("Bom dia, João! Tudo ótimo por aqui, e contigo? Já sabe o que vai pedir hoje?")]);
      await runBotTurn(PHONE, [msg({ content: text })], d);
      expect(ctas).toHaveLength(0);
      expect(sent).toHaveLength(1);
    },
  );

  describe("atendimento com ciclo limpo", () => {
    const openStore = () => {
      h.persona = { style: "OBJECTIVE", tone: "HAPPY", emojis: "MODERATE", advanced: { enabled: false, traits: "", quirks: "", humor: "", principles: "" } };
    };

    it("pedido direto de cardápio: atalho sem IA, uma mensagem com o botão", async () => {
      openStore();
      const { d, sent, ctas, requests } = deps([]);
      const timings: TurnTiming[] = [];
      d.onTiming = (t) => timings.push(t);
      expect(await runBotTurn(PHONE, [msg({ content: "Ta eu quero o cardápio" })], d)).toBe(true);
      expect(requests).toHaveLength(0);
      expect(sent).toEqual([]);
      expect(ctas).toHaveLength(1);
      expect(ctas[0].body).toContain("botão");
      expect(timings).toMatchObject([{ fastPath: true, route: "fast_menu", llmCalls: 0 }]);
    });

    it("dúvida antes de pedir vai para a atendente e sai em uma única resposta, sem empurrar o link", async () => {
      openStore();
      const reply = "Temos o Nova York por R$ 35,00. Quantas pessoas vão comer?\n\nPosso sugerir os adicionais.";
      const { d, sent, ctas, requests } = deps([modelText(reply)]);
      expect(await runBotTurn(PHONE, [msg({ content: "Vocês tem combo pra 3 pessoas?" })], d)).toBe(true);
      expect(requests).toHaveLength(1);
      expect(sent).toHaveLength(1);
      expect(ctas).toHaveLength(0);
    });

    it("conversa de horas atrás não vai ao modelo; a do ciclo vai, e entra na regra de não repetir", async () => {
      h.rows.set(whatsappMessages, [
        { role: "assistant", content: "Tem sim, é só falar.", createdAt: minutesAgo(5) },
        { role: "user", content: "tem molho extra?", createdAt: minutesAgo(6) },
        { role: "assistant", content: "Muito obrigado pelo carinho!", createdAt: minutesAgo(8 * 60) },
        { role: "user", content: "5", createdAt: minutesAgo(8 * 60 + 1) },
      ]);
      const { d, requests } = deps([modelText("Estamos sim!")]);
      await runBotTurn(PHONE, [msg({ wamid: "w9", content: "Opa já tão atendendo?" })], d);
      expect(JSON.stringify(requests[0].contents)).not.toContain("carinho");
      expect(requests[0].systemInstruction).not.toContain("carinho");
      expect(requests[0].systemInstruction).toContain("Nunca repita saudações, agradecimentos ou frases que você já enviou nesta conversa.");
      expect(requests[0].systemInstruction).toContain('- "Tem sim, é só falar."');
      expect(requests[0].systemInstruction).toContain("Burgers: Nova York (");
      expect(requests[0].systemInstruction).not.toContain('"priceCents"'); // cardápio compacto, sem o JSON inteiro
    });

    it("resposta repetida: tenta reescrever uma vez antes de desistir", async () => {
      const frase = "Não consegui entender direitinho o que você quer, pode explicar de outro jeito?";
      h.rows.set(whatsappMessages, [{ role: "assistant", content: frase, createdAt: minutesAgo(1) }]);
      const { d, sent, requests } = deps([modelText(frase), modelText("Me conta com outras palavras o que você procura?")]);
      await runBotTurn(PHONE, [msg({ content: "aaa" })], d);
      expect(requests).toHaveLength(2);
      expect(sent).toEqual(["Me conta com outras palavras o que você procura?"]);
    });
  });

  it("a resposta é persistida em whatsapp_messages antes de o turno terminar", async () => {
    const { d } = deps([modelText("Anotado.")]);
    await runBotTurn(PHONE, [msg()], d);
    const saved = h.writes.find((w) => w.op === "insert" && w.table === whatsappMessages);
    expect(saved?.values).toMatchObject({ phone: PHONE, role: "assistant", content: "Anotado." });
  });

  it("2) falha total do Gemini: retorna false e NÃO escreve nada ao cliente (o inbox tenta de novo)", async () => {
    const { d, sent } = deps([]);
    d.generate = async () => {
      throw new Error("todos os modelos falharam");
    };
    expect(await runBotTurn(PHONE, [msg()], d)).toBe(false);
    expect(sent).toEqual([]);
  });

  it("resposta vazia do modelo (bloqueio) também é falha silenciosa", async () => {
    const { d, sent } = deps([]); // generate devolve null
    expect(await runBotTurn(PHONE, [msg()], d)).toBe(false);
    expect(sent).toEqual([]);
  });

  it("cliente escreveu de novo durante o turno: nada é enviado e o turno devolve 'superseded'", async () => {
    const { d, sent } = deps([modelText("Anotado!")]);
    d.hasNewer = async () => true;
    expect(await runBotTurn(PHONE, [msg()], d)).toBe("superseded");
    expect(sent).toEqual([]);
  });

  it("sucesso devolve true e não manda contingência", async () => {
    const { d, sent } = deps([modelText("Anotado!")]);
    expect(await runBotTurn(PHONE, [msg()], d)).toBe(true);
    expect(sent).toEqual(["Anotado!"]);
  });

  it("falha no envio pela Meta: retorna false sem tentar outra mensagem (o lote volta à fila)", async () => {
    const { d } = deps([modelText("Anotado!")]);
    const calls: string[] = [];
    d.sendText = async (_t, text) => {
      calls.push(text);
      throw new Error("meta fora");
    };
    expect(await runBotTurn(PHONE, [msg()], d)).toBe(false);
    expect(calls).toHaveLength(1);
  });
});
