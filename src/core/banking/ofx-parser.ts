/**
 * Parser puro de extrato OFX (SGML 1.x e XML 2.x) dos bancos brasileiros. Não usa float: o valor vira
 * centavos a partir do texto. Transação sem FITID ou sem valor/data válidos é descartada e contada, porque
 * sem FITID não há como evitar a reimportação em duplicidade.
 */

export class OfxParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OfxParseError";
  }
}

export type OfxTransaction = {
  type: string;
  /** `YYYY-MM-DD`. */
  postedDate: string;
  /** Com sinal: crédito positivo, débito negativo. */
  amountCents: number;
  fitId: string;
  memo: string;
};

export type OfxStatement = {
  bankId: string | null;
  accountId: string | null;
  startDate: string | null;
  endDate: string | null;
  transactions: OfxTransaction[];
  /** Repetidas no mesmo arquivo (mesmo FITID). */
  duplicatesIgnored: number;
  /** Sem FITID, valor ou data válidos. */
  invalidIgnored: number;
};

/** `YYYYMMDD` seguido (ou não) de hora, milissegundos e fuso (`[-3:BRT]`). Devolve `YYYY-MM-DD` ou nulo. */
export function ofxDateToIso(value: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:[\d.[\]:+\-A-Za-z\s]*)$/.exec(value.trim());
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

/**
 * Valor OFX em centavos. Aceita ponto ou vírgula decimal; com os dois, o último separador é o decimal.
 * Mais de 2 casas significativas é recusado (nunca arredondamos dinheiro de extrato).
 */
export function ofxAmountToCents(value: string): number | null {
  const raw = value.trim();
  if (!/^[+-]?[\d.,]+$/.test(raw) || !/\d/.test(raw)) return null;
  const negative = raw.startsWith("-");
  const body = raw.replace(/^[+-]/, "");
  const last = Math.max(body.lastIndexOf("."), body.lastIndexOf(","));
  const intPart = (last === -1 ? body : body.slice(0, last)).replace(/[.,]/g, "");
  let frac = last === -1 ? "" : body.slice(last + 1).replace(/0+$/, "");
  if (frac.length > 2 || /[.,]/.test(frac)) return null;
  frac = frac.padEnd(2, "0");
  const cents = Number(intPart || "0") * 100 + Number(frac);
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&#39;": "'" };
const decodeEntities = (text: string) => text.replace(/&(?:amp|lt|gt|quot|apos|#39);/g, (e) => ENTITIES[e] ?? e);

/** Valor da primeira ocorrência de `<TAG>` (funciona com ou sem a tag de fechamento). */
function tagValue(block: string, tag: string): string | null {
  const m = new RegExp(`<${tag}>\\s*([^<\\r\\n]*)`, "i").exec(block);
  const v = m?.[1]?.trim();
  return v ? decodeEntities(v) : null;
}

export function parseOfx(text: string): OfxStatement {
  if (!/<OFX[\s>]/i.test(text)) throw new OfxParseError("O arquivo não parece ser um extrato OFX.");

  const blocks = [...text.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|<\/CCSTMTRS>|$)/gi)].map((m) => m[1]);
  if (blocks.length === 0) throw new OfxParseError("Nenhuma transação encontrada no extrato.");

  const head = text.slice(0, text.search(/<STMTTRN>/i));
  const transactions: OfxTransaction[] = [];
  const seen = new Set<string>();
  let duplicatesIgnored = 0;
  let invalidIgnored = 0;

  for (const block of blocks) {
    const fitId = tagValue(block, "FITID");
    const postedDate = ofxDateToIso(tagValue(block, "DTPOSTED") ?? "");
    const amountCents = ofxAmountToCents(tagValue(block, "TRNAMT") ?? "");
    if (!fitId || !postedDate || amountCents === null || amountCents === 0) {
      invalidIgnored++;
      continue;
    }
    if (seen.has(fitId)) {
      duplicatesIgnored++;
      continue;
    }
    seen.add(fitId);
    transactions.push({
      type: (tagValue(block, "TRNTYPE") ?? "OTHER").toUpperCase(),
      postedDate,
      amountCents,
      fitId,
      memo: tagValue(block, "MEMO") ?? tagValue(block, "NAME") ?? "",
    });
  }
  if (transactions.length === 0) throw new OfxParseError("Nenhuma transação válida no extrato.");

  const dateOf = (tag: string) => {
    const v = tagValue(head, tag);
    return v ? ofxDateToIso(v) : null;
  };
  return {
    bankId: tagValue(head, "BANKID"),
    accountId: tagValue(head, "ACCTID"),
    startDate: dateOf("DTSTART"),
    endDate: dateOf("DTEND"),
    transactions,
    duplicatesIgnored,
    invalidIgnored,
  };
}
