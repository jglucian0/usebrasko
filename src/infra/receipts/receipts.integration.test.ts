/**
 * Notinha de compra por foto, com SQL real (PGlite): só o dono aciona o fluxo, idempotência por wamid,
 * rascunho SEM efeito no estoque/DRE e aprovação atômica (estoque + custo médio + lançamento) respeitando o fechamento.
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ExtractedReceipt } from "@/services/fiscal/receipt-ocr";
import { financeSettings, financialEntries, ingredients, receiptDrafts, stockMovements, supplierItemMappings } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { ingredientState, seedIngredient, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { approveReceiptDraft, createReceiptDraft, loadReceiptDraft, loadSavedMappings, rejectReceiptDraft } from "./drafts";
import { partitionOwnerMessages, processOwnerReceipt, processOwnerText, secureBaseUrl, type IntakeDeps } from "./whatsapp-intake";

const OWNER = "5544999112233";
const RECEIPT: ExtractedReceipt = {
  merchantName: "Mercado Bom Preço",
  merchantCnpj: "12345678000190",
  date: "2026-11-20",
  totalCents: 14_300,
  items: [
    { name: "QUEIJO MUSSARELA KG", qty: 2.5, unit: "KG", unitCents: 4000, totalCents: 10_000, code: "789" },
    { name: "SABONETE", qty: 1, unit: "UN", unitCents: 800, totalCents: 800 },
    { name: "SACOLA BAG", qty: 10, unit: "UN", unitCents: 350, totalCents: 3_500 },
  ],
};

/** O que a IA devolve para "queijo 2kg R$ 40, agua sem gas 1,40R$ 10un". */
const TEXT_RECEIPT: ExtractedReceipt = {
  merchantName: "",
  merchantCnpj: null,
  date: null,
  totalCents: 5400,
  items: [
    { name: "queijo", qty: 2, unit: "KG", unitCents: 2000, totalCents: 4000 },
    { name: "agua sem gas", qty: 10, unit: "UN", unitCents: 140, totalCents: 1400 },
  ],
};

let tenantId: string;
beforeEach(async () => {
  await resetTestDb();
  tenantId = await seedTenant((await getTestDb()).db);
});

function deps(over: Partial<IntakeDeps> = {}): IntakeDeps & { replies: { to: string; text: string }[]; buttons: { to: string; body: string; buttonText: string; url: string }[] } {
  const replies: { to: string; text: string }[] = [];
  const buttons: { to: string; body: string; buttonText: string; url: string }[] = [];
  return {
    loadOwnerPhone: async () => "(44) 99911-2233",
    download: async () => ({ buffer: Buffer.from("img"), mimeType: "image/jpeg" }),
    extract: vi.fn(async () => ({ ok: true as const, method: "SEFAZ_QR" as const, receipt: RECEIPT })),
    extractText: vi.fn(async () => ({ ok: true as const, method: "VISION_AI" as const, receipt: TEXT_RECEIPT })),
    reply: async (to, text) => {
      replies.push({ to, text });
    },
    replyCta: async (to, body, buttonText, url) => {
      replies.push({ to, text: body });
      buttons.push({ to, body, buttonText, url });
    },
    adminBaseUrl: "https://loja.example",
    ...over,
    replies,
    buttons,
  };
}

const img = (phone: string, wamid: string) => ({ wamid, phone, mediaType: "image" as const, content: "[imagem]", mediaId: "m-" + wamid, raw: {} });

async function counts() {
  const { db } = await getTestDb();
  const [m, e] = await Promise.all([
    db.select().from(stockMovements).where(eq(stockMovements.tenantId, tenantId)),
    db.select().from(financialEntries).where(eq(financialEntries.tenantId, tenantId)),
  ]);
  return { movements: m.length, entries: e.length };
}

const ownerMsg = (wamid: string, mediaType: "text" | "audio" | "sticker" | "interactive", content = "x") => ({ wamid, phone: OWNER, mediaType, content, raw: {} });

describe("só o dono aciona o fluxo de compras — e a Malu nunca responde o número dele", () => {
  it("foto do dono vira notinha, texto do dono vira lançamento por texto; outro número segue com o bot", async () => {
    const d = deps();
    const { photos, texts, rest } = await partitionOwnerMessages(
      [img("5544988887777", "w1"), img(OWNER, "w2"), img("554499112233", "w3"), ownerMsg("t1", "text", "queijo 2kg R$ 40")],
      tenantId,
      d,
    );
    expect(photos.map((m) => m.wamid)).toEqual(["w2", "w3"]);
    expect(texts.map((m) => m.wamid)).toEqual(["t1"]);
    expect(rest.map((m) => m.wamid)).toEqual(["w1"]);
  });
  it("áudio, figurinha e botão do dono não vão para a Malu (descartados em silêncio)", async () => {
    const { photos, texts, rest } = await partitionOwnerMessages(
      [ownerMsg("a1", "audio"), ownerMsg("s1", "sticker"), ownerMsg("i1", "interactive"), { wamid: "c1", phone: "5544988887777", mediaType: "text" as const, content: "oi", raw: {} }],
      tenantId,
      deps(),
    );
    expect(photos).toEqual([]);
    expect(texts).toEqual([]);
    expect(rest.map((m) => m.wamid)).toEqual(["c1"]);
  });
  it("sem telefone do dono configurado, ninguém é desviado", async () => {
    const { photos, texts, rest } = await partitionOwnerMessages([img(OWNER, "w1"), ownerMsg("t1", "text")], tenantId, deps({ loadOwnerPhone: async () => null }));
    expect(photos).toEqual([]);
    expect(texts).toEqual([]);
    expect(rest).toHaveLength(2);
  });
  it("falha ao consultar o dono: nada é desviado (fica com o bot)", async () => {
    const { photos, texts, rest } = await partitionOwnerMessages([img(OWNER, "w1")], tenantId, deps({ loadOwnerPhone: async () => { throw new Error("db"); } }));
    expect(photos).toEqual([]);
    expect(texts).toEqual([]);
    expect(rest).toHaveLength(1);
  });
});

describe("processOwnerText — lançamento por texto", () => {
  const job = (wamid: string, text: string) => ({ wamid, phone: OWNER, text });

  it("lê o texto, cria o rascunho SEM mexer em estoque/DRE e responde com o que entendeu", async () => {
    const d = deps();
    const r = await processOwnerText(tenantId, job("t1", "queijo 2kg R$ 40, agua sem gas 1,40R$ 10un."), d);
    expect(r.status).toBe("CREATED");
    expect(d.extractText).toHaveBeenCalledWith("queijo 2kg R$ 40, agua sem gas 1,40R$ 10un.");
    const { db } = await getTestDb();
    const [draft] = await db.select().from(receiptDrafts).where(eq(receiptDrafts.tenantId, tenantId));
    expect(draft).toMatchObject({ source: "WHATSAPP", whatsappMessageId: "t1", extractionMethod: "VISION_AI", status: "PENDING_REVIEW", totalCents: 5400 });
    expect(await counts()).toEqual({ movements: 0, entries: 0 });
    expect(d.replies[0].text).toContain("queijo");
    expect(d.replies[0].text).toContain("14,00"); // 10 un × R$ 1,40
    expect(d.buttons[0].url).toContain(`/admin/estoque/conferir/${draft.id}`);
    expect(d.replies[0].text).not.toContain("http"); // o link vai só no botão
  });

  it("idempotência: o mesmo wamid não lê nem cria duas vezes", async () => {
    const d = deps();
    const a = await processOwnerText(tenantId, job("t1", "queijo 2kg R$ 40"), d);
    const b = await processOwnerText(tenantId, job("t1", "queijo 2kg R$ 40"), d);
    expect([a.status, b.status]).toEqual(["CREATED", "DUPLICATE"]);
    expect(d.extractText).toHaveBeenCalledTimes(1);
    expect(d.replies).toHaveLength(1);
  });

  it("mensagem sem número (ex.: oi): ensina o formato e nem chama a IA", async () => {
    const d = deps();
    const r = await processOwnerText(tenantId, job("t2", "oi"), d);
    expect(r.status).toBe("NOT_UNDERSTOOD");
    expect(d.extractText).not.toHaveBeenCalled();
    expect(d.replies[0].text).toMatch(/queijo 2kg/i);
    const { db } = await getTestDb();
    expect(await db.select().from(receiptDrafts)).toHaveLength(0);
  });

  it("a IA não entendeu: ensina o formato e não grava rascunho", async () => {
    const d = deps({ extractText: async () => ({ ok: false, reason: "UNREADABLE" }) });
    const r = await processOwnerText(tenantId, job("t3", "comprei 3 coisas ontem"), d);
    expect(r.status).toBe("NOT_UNDERSTOOD");
    expect(d.replies[0].text).toMatch(/não entendi/i);
    const { db } = await getTestDb();
    expect(await db.select().from(receiptDrafts)).toHaveLength(0);
  });
});

describe("processOwnerReceipt", () => {
  it("salva o rascunho SEM mexer em estoque nem DRE e responde com resumo e link de conferência", async () => {
    const d = deps();
    const r = await processOwnerReceipt(tenantId, { wamid: "w1", phone: OWNER, mediaId: "m1" }, d);
    expect(r.status).toBe("CREATED");
    const { db } = await getTestDb();
    const [draft] = await db.select().from(receiptDrafts).where(eq(receiptDrafts.tenantId, tenantId));
    expect(draft).toMatchObject({ source: "WHATSAPP", whatsappMessageId: "w1", extractionMethod: "SEFAZ_QR", status: "PENDING_REVIEW", totalCents: 14_300, receiptDate: "2026-11-20" });
    expect(draft.rawItemsJson).toHaveLength(3);
    expect(await counts()).toEqual({ movements: 0, entries: 0 });

    expect(d.replies).toHaveLength(1);
    expect(d.replies[0].to).toBe(OWNER);
    expect(d.replies[0].text).toContain("Mercado Bom Preço");
    expect(d.replies[0].text).toContain("QUEIJO MUSSARELA KG");
    expect(d.replies[0].text).toContain("143,00");
    expect(d.buttons[0]).toMatchObject({ to: OWNER, buttonText: "Conferir notinha", url: `https://loja.example/admin/estoque/conferir/${draft.id}` });
    expect(d.replies[0].text).not.toContain("https://");
  });

  it("idempotência: o mesmo wamid duas vezes gera um rascunho, uma resposta e uma leitura", async () => {
    const d = deps();
    const a = await processOwnerReceipt(tenantId, { wamid: "w1", phone: OWNER, mediaId: "m1" }, d);
    const b = await processOwnerReceipt(tenantId, { wamid: "w1", phone: OWNER, mediaId: "m1" }, d);
    expect([a.status, b.status]).toEqual(["CREATED", "DUPLICATE"]);
    const { db } = await getTestDb();
    expect(await db.select().from(receiptDrafts)).toHaveLength(1);
    expect(d.replies).toHaveLength(1);
    expect(d.extract).toHaveBeenCalledTimes(1);
  });

  it("disparo simultâneo do mesmo wamid: só um rascunho e uma resposta", async () => {
    const d = deps();
    const results = await Promise.all([1, 2, 3].map(() => processOwnerReceipt(tenantId, { wamid: "w9", phone: OWNER, mediaId: "m9" }, d)));
    expect(results.filter((r) => r.status === "CREATED")).toHaveLength(1);
    const { db } = await getTestDb();
    expect(await db.select().from(receiptDrafts)).toHaveLength(1);
    expect(d.replies).toHaveLength(1);
  });

  it("foto ilegível: avisa o dono e não grava rascunho", async () => {
    const d = deps({ extract: async () => ({ ok: false, reason: "UNREADABLE" }) });
    const r = await processOwnerReceipt(tenantId, { wamid: "w2", phone: OWNER, mediaId: "m2" }, d);
    expect(r.status).toBe("UNREADABLE");
    const { db } = await getTestDb();
    expect(await db.select().from(receiptDrafts)).toHaveLength(0);
    expect(d.replies[0].text).toMatch(/não consegui ler/i);
  });

  it("falha ao baixar a mídia: avisa e não grava", async () => {
    const d = deps({ download: async () => { throw new Error("meta"); } });
    const r = await processOwnerReceipt(tenantId, { wamid: "w3", phone: OWNER, mediaId: "m3" }, d);
    expect(r.status).toBe("UNREADABLE");
    expect(d.replies).toHaveLength(1);
  });
});

async function draftFor(receipt = RECEIPT) {
  const created = await createReceiptDraft(tenantId, { source: "UPLOAD", method: "VISION_AI", receipt });
  return created!.id;
}
const PAY = { method: "PIX" as const };

describe("approveReceiptDraft", () => {
  it("entra no estoque (kg->g), atualiza o custo médio, lança por conta e salva o de-para", async () => {
    const { db } = await getTestDb();
    const queijo = await seedIngredient(db, tenantId, { name: "Queijo", stock: 1000, avgCostMicro: 2_000_000 }); // 1000 g a R$ 0,02/g
    const id = await draftFor();

    const r = await approveReceiptDraft(
      tenantId,
      id,
      [
        { index: 0, ignore: false, ingredientId: queijo, factor: null, accountCode: null, qty: 2.5, unit: "KG", totalCents: 10_000 },
        { index: 1, ignore: true, ingredientId: null, factor: null, accountCode: null, qty: 1, unit: "UN", totalCents: 800 },
        { index: 2, ignore: false, ingredientId: null, factor: null, accountCode: "5.06", qty: 10, unit: "UN", totalCents: 3_500 },
      ],
      PAY,
    );
    expect(r).toMatchObject({ ok: true, totalCents: 13_500, purchasedIngredients: 1 });

    // Custo médio: (1000 g × 2.000.000 + 10.000 c × 1.000.000) / 3500 g
    expect(await ingredientState(db, queijo)).toEqual({ stock: 3500, avg: Math.round((1000 * 2_000_000 + 10_000 * 1_000_000) / 3500) });
    const [mv] = await db.select().from(stockMovements).where(eq(stockMovements.tenantId, tenantId));
    expect(mv).toMatchObject({ type: "PURCHASE_IN", qtyBaseUnit: 2500, totalCostCents: 10_000, sourceType: "RECEIPT", sourceId: id });

    const entries = await db.select().from(financialEntries).where(eq(financialEntries.tenantId, tenantId));
    expect(entries.map((e) => [e.sourceType, e.sourceId, e.amountCents, e.competenceDate, e.status, e.settlementDate, e.paymentMethod]).sort()).toEqual(
      [
        ["RECEIPT", `${id}:3.01`, 10_000, "2026-11-20", "SETTLED", "2026-11-20", "PIX"],
        ["RECEIPT", `${id}:5.06`, 3_500, "2026-11-20", "SETTLED", "2026-11-20", "PIX"],
      ].sort(),
    );

    const draft = await loadReceiptDraft(tenantId, id);
    expect(draft?.status).toBe("APPROVED");
    // De-para por fornecedor: a próxima notinha já sugere o vínculo.
    const saved = await loadSavedMappings(tenantId, "12345678000190");
    expect(saved.get("789")).toEqual({ ingredientId: queijo, factor: null });
    expect((await db.select().from(supplierItemMappings)).length).toBe(1);
  });

  it("aprovar duas vezes não duplica estoque nem lançamento", async () => {
    const { db } = await getTestDb();
    const queijo = await seedIngredient(db, tenantId, { name: "Queijo" });
    const id = await draftFor();
    const lines = [{ index: 0, ignore: false, ingredientId: queijo, factor: null, accountCode: null, qty: 2.5, unit: "KG", totalCents: 10_000 }];
    const first = await approveReceiptDraft(tenantId, id, lines, PAY);
    const again = await approveReceiptDraft(tenantId, id, lines, PAY);
    expect(first.ok).toBe(true);
    expect(again).toMatchObject({ ok: false, code: "ALREADY_DECIDED" });
    expect(await ingredientState(db, queijo)).toEqual({ stock: 2500, avg: 4_000_000 });
    expect(await counts()).toEqual({ movements: 1, entries: 1 });
  });

  it("mês fechado: recusa e não grava NADA (estoque, lançamento e rascunho intactos)", async () => {
    const { db } = await getTestDb();
    const queijo = await seedIngredient(db, tenantId, { name: "Queijo" });
    await db.insert(financeSettings).values({ tenantId, settings: {}, accountingClosedUntil: "2026-11-30" });
    const id = await draftFor();
    const r = await approveReceiptDraft(tenantId, id, [{ index: 0, ignore: false, ingredientId: queijo, factor: null, accountCode: null, qty: 2.5, unit: "KG", totalCents: 10_000 }], PAY);
    expect(r).toMatchObject({ ok: false, code: "PERIOD_CLOSED" });
    expect(await ingredientState(db, queijo)).toEqual({ stock: 0, avg: 0 });
    expect(await counts()).toEqual({ movements: 0, entries: 0 });
    expect((await loadReceiptDraft(tenantId, id))?.status).toBe("PENDING_REVIEW");
  });

  it("mês seguinte ao fechado passa", async () => {
    const { db } = await getTestDb();
    const queijo = await seedIngredient(db, tenantId, { name: "Queijo" });
    await db.insert(financeSettings).values({ tenantId, settings: {}, accountingClosedUntil: "2026-10-31" });
    const id = await draftFor();
    const r = await approveReceiptDraft(tenantId, id, [{ index: 0, ignore: false, ingredientId: queijo, factor: null, accountCode: null, qty: 2.5, unit: "KG", totalCents: 10_000 }], PAY);
    expect(r.ok).toBe(true);
  });

  it("plano inválido (item sem vínculo/conta) não grava nada", async () => {
    const id = await draftFor();
    const r = await approveReceiptDraft(tenantId, id, [{ index: 0, ignore: false, ingredientId: null, factor: null, accountCode: null, qty: 1, unit: "UN", totalCents: 100 }], PAY);
    expect(r).toMatchObject({ ok: false, code: "INVALID_PLAN" });
    expect(await counts()).toEqual({ movements: 0, entries: 0 });
  });

  it("rascunho de outro tenant não é encontrado", async () => {
    const { db } = await getTestDb();
    const other = await seedTenant(db);
    const id = await draftFor();
    const r = await approveReceiptDraft(other, id, [], PAY);
    expect(r).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("rejeitar marca o rascunho e impede a aprovação depois", async () => {
    const { db } = await getTestDb();
    const queijo = await seedIngredient(db, tenantId, { name: "Queijo" });
    const id = await draftFor();
    expect(await rejectReceiptDraft(tenantId, id)).toBe(true);
    expect(await rejectReceiptDraft(tenantId, id)).toBe(false);
    const r = await approveReceiptDraft(tenantId, id, [{ index: 0, ignore: false, ingredientId: queijo, factor: null, accountCode: null, qty: 2.5, unit: "KG", totalCents: 10_000 }], PAY);
    expect(r).toMatchObject({ ok: false, code: "ALREADY_DECIDED" });
    expect(await counts()).toEqual({ movements: 0, entries: 0 });
  });
});

describe("aprovar criando insumos novos (ainda não cadastrados)", () => {
  const newLine = (index: number, name: string, extra: Partial<Parameters<typeof approveReceiptDraft>[2][number]> = {}) => ({
    index,
    ignore: false,
    ingredientId: null,
    factor: null,
    accountCode: null,
    qty: 1,
    unit: "UN",
    totalCents: 100,
    newIngredient: { name, baseUnit: "UN" as const, accountCode: "3.01" as const },
    ...extra,
  });

  it("cria o insumo, dá entrada com custo da compra e salva o de-para para a próxima vez", async () => {
    const { db } = await getTestDb();
    const id = await draftFor();
    const r = await approveReceiptDraft(
      tenantId,
      id,
      [
        newLine(0, "Queijo mussarela", { qty: 2.5, unit: "KG", totalCents: 10_000, newIngredient: { name: "Queijo mussarela", baseUnit: "G", accountCode: "3.01" } }),
        newLine(2, "Sacola bag", { qty: 10, unit: "UN", totalCents: 3_500, newIngredient: { name: "Sacola bag", baseUnit: "UN", accountCode: "3.02" } }),
        { index: 1, ignore: true, ingredientId: null, factor: null, accountCode: null, qty: 1, unit: "UN", totalCents: 800 },
      ],
      PAY,
    );
    expect(r).toMatchObject({ ok: true, totalCents: 13_500, purchasedIngredients: 2, createdIngredients: 2 });

    const rows = await db.select().from(ingredients).where(eq(ingredients.tenantId, tenantId));
    const queijo = rows.find((x) => x.name === "Queijo mussarela")!;
    const sacola = rows.find((x) => x.name === "Sacola bag")!;
    expect(queijo).toMatchObject({ baseUnit: "G", currentStockBaseQty: 2500, averageCostMicro: 4_000_000, active: true });
    expect(sacola).toMatchObject({ baseUnit: "UN", currentStockBaseQty: 10, averageCostMicro: 350_000_000 });

    // Cada insumo caiu na conta que o dono escolheu (3.01 e 3.02).
    const entries = await db.select().from(financialEntries).where(eq(financialEntries.tenantId, tenantId));
    expect(entries.map((e) => [e.sourceId, e.amountCents]).sort()).toEqual([[`${id}:3.01`, 10_000], [`${id}:3.02`, 3_500]].sort());

    const saved = await loadSavedMappings(tenantId, "12345678000190");
    expect(saved.get("789")).toEqual({ ingredientId: queijo.id, factor: null });
  });

  it("duas linhas com o mesmo nome novo viram UM insumo", async () => {
    const { db } = await getTestDb();
    const id = await draftFor();
    const r = await approveReceiptDraft(tenantId, id, [newLine(0, "Maionese", { qty: 1, unit: "UN", totalCents: 500 }), newLine(1, "maionese", { qty: 2, unit: "UN", totalCents: 1200 })], PAY);
    expect(r).toMatchObject({ ok: true, createdIngredients: 1 });
    const rows = await db.select().from(ingredients).where(eq(ingredients.tenantId, tenantId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ currentStockBaseQty: 3, averageCostMicro: Math.round((1700 * 1_000_000) / 3) });
  });

  it("já existe insumo com esse nome (mesmo com outra caixa/acento): recusa e não grava nada", async () => {
    const { db } = await getTestDb();
    await seedIngredient(db, tenantId, { name: "Água sem Gás", baseUnit: "UN" });
    const id = await draftFor();
    const r = await approveReceiptDraft(tenantId, id, [newLine(0, "agua sem gas")], PAY);
    expect(r).toMatchObject({ ok: false, code: "INVALID_PLAN" });
    expect(await db.select().from(ingredients).where(eq(ingredients.tenantId, tenantId))).toHaveLength(1);
    expect(await counts()).toEqual({ movements: 0, entries: 0 });
    expect((await loadReceiptDraft(tenantId, id))?.status).toBe("PENDING_REVIEW");
  });

  it("mês fechado: nem o insumo novo é criado", async () => {
    const { db } = await getTestDb();
    await db.insert(financeSettings).values({ tenantId, settings: {}, accountingClosedUntil: "2026-11-30" });
    const id = await draftFor();
    const r = await approveReceiptDraft(tenantId, id, [newLine(0, "Queijo")], PAY);
    expect(r).toMatchObject({ ok: false, code: "PERIOD_CLOSED" });
    expect(await db.select().from(ingredients).where(eq(ingredients.tenantId, tenantId))).toHaveLength(0);
  });

  it("conversão impossível (embalagem sem fator) ou nome curto: recusa sem criar", async () => {
    const { db } = await getTestDb();
    const id = await draftFor();
    const noFactor = await approveReceiptDraft(tenantId, id, [newLine(0, "Refrigerante", { unit: "CX" })], PAY);
    expect(noFactor).toMatchObject({ ok: false, code: "INVALID_PLAN" });
    const tiny = await approveReceiptDraft(tenantId, id, [newLine(0, "x")], PAY);
    expect(tiny).toMatchObject({ ok: false, code: "INVALID_PLAN" });
    expect(await db.select().from(ingredients).where(eq(ingredients.tenantId, tenantId))).toHaveLength(0);
  });

  it("aprovar duas vezes não cria o insumo duas vezes", async () => {
    const { db } = await getTestDb();
    const id = await draftFor();
    const lines = [newLine(0, "Queijo", { qty: 2, unit: "UN", totalCents: 400 })];
    expect((await approveReceiptDraft(tenantId, id, lines, PAY)).ok).toBe(true);
    expect(await approveReceiptDraft(tenantId, id, lines, PAY)).toMatchObject({ ok: false, code: "ALREADY_DECIDED" });
    expect(await db.select().from(ingredients).where(eq(ingredients.tenantId, tenantId))).toHaveLength(1);
  });
});

describe("secureBaseUrl", () => {
  it("link do painel sempre https (menos localhost)", () => {
    expect(secureBaseUrl("http://www.passaporteburguer.com.br")).toBe("https://www.passaporteburguer.com.br");
    expect(secureBaseUrl("https://x.com")).toBe("https://x.com");
    expect(secureBaseUrl("http://localhost:3000")).toBe("http://localhost:3000");
  });
});

// Garante que o filtro por tenant do de-para não vaza entre lojas.
describe("loadSavedMappings", () => {
  it("é por tenant", async () => {
    const { db } = await getTestDb();
    const other = await seedTenant(db);
    const ing = await seedIngredient(db, other, { name: "Queijo" });
    await db.insert(supplierItemMappings).values({ tenantId: other, supplierCnpj: "12345678000190", supplierItemCode: "789", supplierItemName: "X", ingredientId: ing });
    expect((await loadSavedMappings(tenantId, "12345678000190")).size).toBe(0);
    void and;
  });
});
