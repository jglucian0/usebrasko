/**
 * Integração com SQL REAL (PostgreSQL em memória via PGlite): importação de NF-e, custo médio ponderado,
 * rateio de frete/desconto, de-para do fornecedor e atomicidade do lote.
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { applyPurchase } from "@/core/inventory/weighted-average";
import { financialEntries, ingredients, nfeImports, stockMovements } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { accessKey, nfeXml } from "@/test/nfe-fixture";
import { ingredientState, seedIngredient, seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

import { importNfe, previewNfe } from "./purchase";

const PAY = { paid: false, settlementDate: null, method: null } as const;
const QUEIJO = { n: 1, cProd: "QJ", xProd: "QUEIJO", uCom: "KG", qCom: "5.2500", vUnCom: "38.9000", vProd: "204.23" };
const CARNE = { n: 2, cProd: "CARNE", xProd: "CARNE CX", uCom: "CX", qCom: "2.0000", vUnCom: "180.0000", vProd: "360.00" };

/** Fórmula do custo médio re-derivada AQUI, de forma independente do código de produção. */
function expectedAvgMicro(stock: number, avg: number, qty: number, totalCents: number): number {
  if (stock <= 0) return Math.round((totalCents * 1_000_000) / qty);
  const num = BigInt(stock) * BigInt(avg) + BigInt(totalCents) * 1_000_000n;
  const den = BigInt(stock + qty);
  return Number((num * 2n + den) / (den * 2n)); // arredonda metade para cima
}

let tenantId: string;
beforeEach(async () => {
  await resetTestDb();
  tenantId = await seedTenant((await getTestDb()).db);
});

describe("importNfe — custo médio ponderado com SQL real", () => {
  it("duas compras: rateia frete/desconto no custo e o custo médio bate com a fórmula independente", async () => {
    const { db } = await getTestDb();
    const queijo = await seedIngredient(db, tenantId, { name: "Queijo" });
    const carne = await seedIngredient(db, tenantId, { name: "Carne" });

    // Nota 1: itens 564,23 + frete líquido de 25,00 (vNF 589,23). Queijo KG->G automático; carne 1 CX = 12.000 g.
    const xml1 = nfeXml({ key: accessKey(1), items: [QUEIJO, CARNE], vNF: "589.23" });
    const r1 = await importNfe(
      tenantId,
      xml1,
      [
        { lineNumber: 1, ingredientId: queijo, factor: null, ignore: false },
        { lineNumber: 2, ingredientId: carne, factor: 12000, ignore: false },
      ],
      PAY,
    );
    expect(r1).toMatchObject({ ok: true, purchasedIngredients: 2, totalCents: 58_923 });

    const m1 = await db.select().from(stockMovements).where(eq(stockMovements.tenantId, tenantId));
    expect(m1).toHaveLength(2);
    // O frete entra no custo: soma dos custos = itens + 25,00, fechando ao centavo.
    expect(m1.reduce((s, m) => s + m.totalCostCents, 0)).toBe(56_423 + 2_500);
    const qj = m1.find((m) => m.ingredientId === queijo)!;
    const cn = m1.find((m) => m.ingredientId === carne)!;
    expect(qj.qtyBaseUnit).toBe(5_250);
    expect(cn.qtyBaseUnit).toBe(24_000);

    // Estoque zerado: o custo médio é o custo unitário da compra.
    const s1 = await ingredientState(db, queijo);
    expect(s1.stock).toBe(5_250);
    expect(s1.avg).toBe(expectedAvgMicro(0, 0, 5_250, qj.totalCostCents));
    expect((await ingredientState(db, carne)).stock).toBe(24_000);

    // Nota 2: queijo 2 kg a R$ 45,00 = 90,00 com desconto de 5,00 (vNF 85,00) => custo 85,00.
    const xml2 = nfeXml({
      key: accessKey(2),
      items: [{ n: 1, cProd: "QJ", xProd: "QUEIJO", uCom: "KG", qCom: "2.0000", vUnCom: "45.0000", vProd: "90.00" }],
      vNF: "85.00",
    });
    const r2 = await importNfe(tenantId, xml2, [{ lineNumber: 1, ingredientId: queijo, factor: null, ignore: false }], PAY);
    expect(r2).toMatchObject({ ok: true, totalCents: 8_500 });

    const s2 = await ingredientState(db, queijo);
    expect(s2.stock).toBe(7_250);
    expect(s2.avg).toBe(expectedAvgMicro(5_250, s1.avg, 2_000, 8_500));

    // O SQL espelha o código puro testado (applyPurchase): mesmo resultado.
    const pure1 = applyPurchase({ qty: 0, avgCostMicro: 0 }, { qty: 5_250, totalCostCents: qj.totalCostCents });
    const pure2 = applyPurchase(pure1, { qty: 2_000, totalCostCents: 8_500 });
    expect({ qty: s2.stock, avgCostMicro: s2.avg }).toEqual(pure2);
  });

  it("estoque negativo recomeça no custo da compra (não mistura saldo negativo na média)", async () => {
    const { db } = await getTestDb();
    const ing = await seedIngredient(db, tenantId, { name: "Pão", baseUnit: "UN", stock: -500, avgCostMicro: 123 });
    const xml = nfeXml({
      key: accessKey(3),
      items: [{ n: 1, cProd: "PAO", xProd: "PAO", uCom: "UN", qCom: "1000.0000", vUnCom: "1.0000", vProd: "1000.00" }],
      vNF: "1000.00",
    });
    const r = await importNfe(tenantId, xml, [{ lineNumber: 1, ingredientId: ing, factor: null, ignore: false }], PAY);
    expect(r.ok).toBe(true);
    const s = await ingredientState(db, ing);
    expect(s.stock).toBe(500);
    expect(s.avg).toBe(100_000_000); // R$ 1,00 por unidade = 100 centavos = 100.000.000 micro
    expect(applyPurchase({ qty: -500, avgCostMicro: 123 }, { qty: 1_000, totalCostCents: 100_000 })).toEqual({ qty: 500, avgCostMicro: 100_000_000 });
  });

  it("lança a compra no razão em 3.01 com competência na emissão e chave NFE_XML", async () => {
    const { db } = await getTestDb();
    const ing = await seedIngredient(db, tenantId, { name: "Queijo" });
    await importNfe(tenantId, nfeXml({ key: accessKey(4), items: [QUEIJO], vNF: "204.23", dhEmi: "2026-03-20T10:00:00-03:00" }), [{ lineNumber: 1, ingredientId: ing, factor: null, ignore: false }], PAY);
    const [entry] = await db.select().from(financialEntries).where(eq(financialEntries.tenantId, tenantId));
    expect(entry).toMatchObject({ amountCents: 20_423, competenceDate: "2026-03-20", sourceType: "NFE_XML", sourceId: accessKey(4), status: "PENDING", settlementDate: null });
  });

  it("nota já importada: DUPLICATE e nada muda (estoque, custo, Kardex, razão)", async () => {
    const { db } = await getTestDb();
    const ing = await seedIngredient(db, tenantId, { name: "Queijo" });
    const xml = nfeXml({ key: accessKey(5), items: [QUEIJO], vNF: "204.23" });
    const lines = [{ lineNumber: 1, ingredientId: ing, factor: null, ignore: false }];
    expect((await importNfe(tenantId, xml, lines, PAY)).ok).toBe(true);
    const before = await ingredientState(db, ing);

    const again = await importNfe(tenantId, xml, lines, PAY);
    expect(again).toMatchObject({ ok: false, code: "DUPLICATE" });
    expect(await ingredientState(db, ing)).toEqual(before);
    expect(await db.select().from(stockMovements)).toHaveLength(1);
    expect(await db.select().from(financialEntries)).toHaveLength(1);
    expect(await db.select().from(nfeImports)).toHaveLength(1);
  });

  it("importações simultâneas da MESMA nota: só uma entra", async () => {
    const { db } = await getTestDb();
    const ing = await seedIngredient(db, tenantId, { name: "Queijo" });
    const xml = nfeXml({ key: accessKey(6), items: [QUEIJO], vNF: "204.23" });
    const lines = [{ lineNumber: 1, ingredientId: ing, factor: null, ignore: false }];
    const results = await Promise.all(Array.from({ length: 5 }, () => importNfe(tenantId, xml, lines, PAY)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.code === "DUPLICATE")).toHaveLength(4);
    expect((await ingredientState(db, ing)).stock).toBe(5_250); // entrou uma vez só
  });

  it("lote atômico: se o razão já tem a chave, TUDO é desfeito (nfe_imports, Kardex, estoque, de-para)", async () => {
    const { db } = await getTestDb();
    const ing = await seedIngredient(db, tenantId, { name: "Queijo" });
    // Lançamento pré-existente com a mesma chave (tenant, NFE_XML, chave) faz o último INSERT do lote falhar.
    const { accountId } = await import("@/test/seed");
    await db.insert(financialEntries).values({
      tenantId,
      accountId: await accountId(db, tenantId, "3.01"),
      description: "colisão",
      amountCents: 1,
      competenceDate: "2026-05-10",
      status: "PENDING",
      sourceType: "NFE_XML",
      sourceId: accessKey(7),
    });
    const r = await importNfe(tenantId, nfeXml({ key: accessKey(7), items: [QUEIJO], vNF: "204.23" }), [{ lineNumber: 1, ingredientId: ing, factor: null, ignore: false }], PAY);
    expect(r.ok).toBe(false);
    expect(await ingredientState(db, ing)).toEqual({ stock: 0, avg: 0 });
    expect(await db.select().from(stockMovements)).toHaveLength(0);
    expect(await db.select().from(nfeImports)).toHaveLength(0);
  });

  it("de-para por CNPJ + código fica salvo e volta no preview da próxima nota", async () => {
    const { db } = await getTestDb();
    const ing = await seedIngredient(db, tenantId, { name: "Carne" });
    await importNfe(tenantId, nfeXml({ key: accessKey(8), items: [CARNE], vNF: "360.00" }), [{ lineNumber: 2, ingredientId: ing, factor: 12000, ignore: false }], PAY);
    const preview = await previewNfe(tenantId, nfeXml({ key: accessKey(9), items: [CARNE], vNF: "360.00" }));
    expect(preview.alreadyImported).toBe(false);
    expect(preview.mappings.CARNE).toEqual({ ingredientId: ing, factor: 12000 });
    expect((await previewNfe(tenantId, nfeXml({ key: accessKey(8), items: [CARNE], vNF: "360.00" }))).alreadyImported).toBe(true);
  });

  it("nota paga já entra liquidada no razão", async () => {
    const { db } = await getTestDb();
    const ing = await seedIngredient(db, tenantId, { name: "Queijo" });
    await importNfe(tenantId, nfeXml({ key: accessKey(10), items: [QUEIJO], vNF: "204.23" }), [{ lineNumber: 1, ingredientId: ing, factor: null, ignore: false }], { paid: true, settlementDate: "2026-05-11", method: "PIX" });
    const [entry] = await db.select().from(financialEntries).where(and(eq(financialEntries.tenantId, tenantId), eq(financialEntries.sourceType, "NFE_XML")));
    expect(entry).toMatchObject({ status: "SETTLED", settlementDate: "2026-05-11", paymentMethod: "PIX" });
  });

  it("não vaza entre tenants: insumo de outra loja é recusado", async () => {
    const { db } = await getTestDb();
    const other = await seedTenant(db);
    const foreign = await seedIngredient(db, other, { name: "Queijo" });
    const r = await importNfe(tenantId, nfeXml({ key: accessKey(11), items: [QUEIJO], vNF: "204.23" }), [{ lineNumber: 1, ingredientId: foreign, factor: null, ignore: false }], PAY);
    expect(r).toMatchObject({ ok: false, code: "INVALID_PLAN" });
    expect(await db.select().from(ingredients).where(eq(ingredients.id, foreign))).toHaveLength(1);
    expect((await ingredientState(db, foreign)).stock).toBe(0);
  });
});
