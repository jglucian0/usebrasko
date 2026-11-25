/**
 * Notinha de compra (cupom fiscal ou recibo): regra pura da conferência. Decide quem é o dono, sugere o
 * vínculo item -> insumo e monta o plano de aprovação (entrada de estoque + lançamentos por conta).
 * A infra só grava o plano.
 */
import { convertPurchaseQty, type BaseUnit } from "@/core/inventory/units";
import { unitCostMicro } from "@/core/inventory/weighted-average";
import { getBrazilianPhoneVariants } from "@/infra/whatsapp/phone";

/** Só o telefone do dono aciona o fluxo de compras; qualquer outro segue no atendimento normal. */
export function isOwnerPhone(from: string, ownerPhone: string | null | undefined): boolean {
  if (!ownerPhone || !from) return false;
  const owner = new Set(getBrazilianPhoneVariants(ownerPhone));
  if (owner.size === 0) return false;
  return getBrazilianPhoneVariants(from).some((v) => owner.has(v));
}

/** Contas aceitas na conferência: insumos, embalagens e outras despesas. */
export const RECEIPT_ACCOUNT_CODES = ["3.01", "3.02", "5.06"] as const;
export type ReceiptAccountCode = (typeof RECEIPT_ACCOUNT_CODES)[number];

export type ReceiptItem = {
  name: string;
  qty: number;
  unit: string;
  unitCents: number;
  totalCents: number;
  /** Código do produto na nota (quando a SEFAZ informa). */
  code?: string;
};

export const normalizeName = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

/** Chave do fornecedor no de-para: CNPJ quando existe; senão o nome normalizado. */
export function supplierMappingKey(r: { merchantCnpj: string | null; merchantName: string }): string {
  const digits = (r.merchantCnpj ?? "").replace(/\D/g, "");
  return digits.length === 14 ? digits : `NOME:${normalizeName(r.merchantName)}`;
}

/** Chave do item no de-para: código do produto quando existe; senão o nome normalizado. */
export function itemMappingKey(item: Pick<ReceiptItem, "name" | "code">): string {
  return item.code?.trim() ? item.code.trim() : `NOME:${normalizeName(item.name)}`;
}

export type LinkSuggestion = { ingredientId: string; factor: number | null; source: "MAPPING" | "NAME" };

/** Vínculo sugerido: mapeamento salvo do fornecedor e, na falta, o nome do insumo contido no do item. */
export function suggestIngredientLink(input: {
  item: ReceiptItem;
  supplierKey: string;
  /** Chave `${supplierKey}|${itemKey}`. */
  mappings: ReadonlyMap<string, { ingredientId: string; factor: number | null }>;
  ingredients: readonly { id: string; name: string; baseUnit: BaseUnit }[];
}): LinkSuggestion | null {
  const saved = input.mappings.get(`${input.supplierKey}|${itemMappingKey(input.item)}`);
  if (saved && input.ingredients.some((i) => i.id === saved.ingredientId)) {
    return { ingredientId: saved.ingredientId, factor: saved.factor, source: "MAPPING" };
  }
  const itemTokens = nameTokens(input.item.name);
  if (itemTokens.size === 0) return null;
  let best: { id: string; shared: number; extra: number } | null = null;
  for (const ing of input.ingredients) {
    const ingTokens = nameTokens(ing.name);
    if (ingTokens.size === 0) continue;
    // Casa quando TODAS as palavras do menor nome aparecem no outro ("queijo" em "queijo mussarela"); uma palavra
    // diferente ("sem" x "com") derruba o casamento. Mais palavras em comum vence; empate: o nome mais enxuto.
    const [small, large] = ingTokens.size <= itemTokens.size ? [ingTokens, itemTokens] : [itemTokens, ingTokens];
    if (![...small].every((t) => large.has(t))) continue;
    const candidate = { id: ing.id, shared: small.size, extra: large.size - small.size };
    if (!best || candidate.shared > best.shared || (candidate.shared === best.shared && candidate.extra < best.extra)) best = candidate;
  }
  return best ? { ingredientId: best.id, factor: null, source: "NAME" } : null;
}

const STOPWORDS = new Set(["DE", "DA", "DO", "DAS", "DOS", "E", "A", "O", "AS", "OS", "EM", "PARA", "C", "S"]);
const UNIT_WORDS = new Set(["KG", "G", "GR", "GRS", "MG", "L", "LT", "LTS", "ML", "UN", "UND", "UNID", "UNI", "PCT", "PC", "CX", "FD", "EMB"]);

/** Palavras que identificam o produto: sem acento/caixa, sem números, medidas ("500G", "2KG"), unidades e ligações ("de"). */
function nameTokens(name: string): Set<string> {
  const out = new Set<string>();
  for (const raw of normalizeName(name).split(/[^A-Z0-9]+/)) {
    if (!raw || STOPWORDS.has(raw) || UNIT_WORDS.has(raw) || /^\d+[A-Z]{0,3}$/.test(raw)) continue;
    out.add(raw.length > 3 && raw.endsWith("S") ? raw.slice(0, -1) : raw); // plural simples: "ovos" = "ovo"
  }
  return out;
}

export type ApprovalLine = {
  index: number;
  ignore: boolean;
  ingredientId: string | null;
  /** Unidades base por 1 unidade de compra; nulo = conversão automática (kg -> g, L -> ml, un). */
  factor: number | null;
  /** Conta de despesa para item SEM insumo vinculado. */
  accountCode: string | null;
  /** Cria o insumo na aprovação (item ainda não cadastrado): vale no lugar de `ingredientId`. */
  newIngredient?: { name: string; baseUnit: BaseUnit; accountCode: ReceiptAccountCode } | null;
  qty: number;
  unit: string;
  totalCents: number;
};

export type ApprovalError = {
  index: number;
  reason: "UNCLASSIFIED" | "NEEDS_FACTOR" | "INCOMPATIBLE" | "INVALID" | "UNKNOWN_INGREDIENT" | "NOTHING_TO_APPROVE" | "INVALID_NAME" | "NAME_EXISTS";
};

export type PlannedPurchase = { ingredientId: string; qty: number; totalCostCents: number; unitCostMicro: number };
export type PlannedReceiptEntry = { accountCode: ReceiptAccountCode; amountCents: number; description: string; sourceId: string };

export type ReceiptApprovalPlan =
  | { ok: true; purchases: PlannedPurchase[]; entries: PlannedReceiptEntry[]; totalCents: number }
  | { ok: false; errors: ApprovalError[] };

export type NewIngredientToCreate = { id: string; name: string; baseUnit: BaseUnit; accountCode: ReceiptAccountCode };

/**
 * Linhas "criar insumo novo": agrupa pelo nome (sem acento/caixa: duas linhas "Maionese"/"maionese" viram UM insumo),
 * gera o id e aponta a linha para ele, para o restante do plano tratar como um insumo qualquer.
 */
export function prepareNewIngredients(
  lines: readonly ApprovalLine[],
  newId: () => string,
): { ok: true; lines: ApprovalLine[]; created: NewIngredientToCreate[] } | { ok: false; errors: ApprovalError[] } {
  const created = new Map<string, NewIngredientToCreate>();
  const errors: ApprovalError[] = [];
  const out = lines.map((line): ApprovalLine => {
    if (line.ignore || line.ingredientId || !line.newIngredient) return line;
    const name = line.newIngredient.name.trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 80) {
      errors.push({ index: line.index, reason: "INVALID_NAME" });
      return line;
    }
    const key = normalizeName(name);
    let target = created.get(key);
    if (!target) {
      target = { id: newId(), name, baseUnit: line.newIngredient.baseUnit, accountCode: line.newIngredient.accountCode };
      created.set(key, target);
    } else if (target.baseUnit !== line.newIngredient.baseUnit) {
      errors.push({ index: line.index, reason: "INCOMPATIBLE" }); // mesmo nome com duas unidades base
    }
    return { ...line, ingredientId: target.id, newIngredient: null };
  });
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, lines: out, created: [...created.values()] };
}

export function planReceiptApproval(input: {
  draftId: string;
  merchantName: string;
  receiptDate: string;
  lines: readonly ApprovalLine[];
  ingredients: ReadonlyMap<string, { baseUnit: BaseUnit; accountCode: string }>;
}): ReceiptApprovalPlan {
  const errors: ApprovalError[] = [];
  const stock = new Map<string, { qty: number; totalCostCents: number }>();
  const byAccount = new Map<ReceiptAccountCode, number>();
  const allowed = new Set<string>(RECEIPT_ACCOUNT_CODES);

  for (const line of input.lines) {
    if (line.ignore) continue;
    if (!Number.isInteger(line.totalCents) || line.totalCents <= 0) {
      errors.push({ index: line.index, reason: "INVALID" });
      continue;
    }

    let accountCode: string | null = null;
    if (line.ingredientId) {
      const ing = input.ingredients.get(line.ingredientId);
      if (!ing) {
        errors.push({ index: line.index, reason: "UNKNOWN_INGREDIENT" });
        continue;
      }
      const converted = convertPurchaseQty({ qty: line.qty, unit: line.unit, target: ing.baseUnit, factor: line.factor });
      if (!converted.ok) {
        errors.push({ index: line.index, reason: converted.reason });
        continue;
      }
      const cur = stock.get(line.ingredientId) ?? { qty: 0, totalCostCents: 0 };
      stock.set(line.ingredientId, { qty: cur.qty + converted.baseQty, totalCostCents: cur.totalCostCents + line.totalCents });
      accountCode = ing.accountCode;
    } else {
      accountCode = line.accountCode;
    }

    if (!accountCode || !allowed.has(accountCode)) {
      errors.push({ index: line.index, reason: "UNCLASSIFIED" });
      continue;
    }
    const code = accountCode as ReceiptAccountCode;
    byAccount.set(code, (byAccount.get(code) ?? 0) + line.totalCents);
  }

  if (errors.length > 0) return { ok: false, errors };
  if (byAccount.size === 0) return { ok: false, errors: [{ index: -1, reason: "NOTHING_TO_APPROVE" }] };

  const purchases = [...stock].map(([ingredientId, v]) => ({
    ingredientId,
    qty: v.qty,
    totalCostCents: v.totalCostCents,
    unitCostMicro: unitCostMicro(v.totalCostCents, v.qty),
  }));
  const entries = RECEIPT_ACCOUNT_CODES.filter((c) => byAccount.has(c)).map((accountCode) => ({
    accountCode,
    amountCents: byAccount.get(accountCode)!,
    description: `Notinha — ${input.merchantName || "compra"}`,
    sourceId: `${input.draftId}:${accountCode}`,
  }));
  return { ok: true, purchases, entries, totalCents: entries.reduce((s, e) => s + e.amountCents, 0) };
}
