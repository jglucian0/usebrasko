/**
 * Leitor determinístico de XML de NF-e modelo 55 (`nfeProc` ou `NFe` solto). Regra pura: não toca em banco.
 * Valores monetários viram centavos a partir do TEXTO do XML (nunca por float). DOCTYPE/entidades são
 * proibidos: o XML vem de upload do usuário.
 */
import { XMLParser, XMLValidator } from "fast-xml-parser";

export type NfeErrorCode =
  | "EMPTY"
  | "TOO_LARGE"
  | "DOCTYPE_FORBIDDEN"
  | "NOT_NFE"
  | "NOT_MODEL_55"
  | "INVALID_KEY"
  | "NO_ITEMS"
  | "INVALID_VALUE";

export class NfeParseError extends Error {
  constructor(
    public readonly code: NfeErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "NfeParseError";
  }
}

export const NFE_ERROR_MESSAGES: Record<NfeErrorCode, string> = {
  EMPTY: "O arquivo está vazio.",
  TOO_LARGE: "O arquivo é grande demais para uma NF-e (máximo 2 MB).",
  DOCTYPE_FORBIDDEN: "XML com DOCTYPE/entidades não é aceito.",
  NOT_NFE: "Este arquivo não é o XML de uma NF-e (use o XML da nota, não o PDF/DANFE).",
  NOT_MODEL_55: "Só NF-e modelo 55 é aceita (NFC-e/cupom não).",
  INVALID_KEY: "A chave de acesso da nota é inválida (esperava 44 dígitos).",
  NO_ITEMS: "A nota não tem itens.",
  INVALID_VALUE: "O XML tem um valor ou data inválidos.",
};

export type NfeItem = {
  lineNumber: number;
  /** Código do produto no fornecedor (texto: preserva zeros à esquerda). */
  code: string;
  name: string;
  unit: string;
  qty: number;
  unitPrice: number;
  totalCents: number;
};

export type ParsedNfe = {
  accessKey: string;
  number: string;
  series: string;
  /** Data de emissão `YYYY-MM-DD` como escrita na nota. */
  issuedOn: string;
  supplier: { cnpj: string; name: string };
  totalCents: number;
  items: NfeItem[];
};

const MAX_CHARS = 2_000_000;

/** "204.23" -> 20423. Aceita só decimal positivo; terceira casa em diante arredonda. */
export function decimalToCents(value: string): number {
  const raw = (value ?? "").trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) throw new NfeParseError("INVALID_VALUE", `Valor inválido: "${value}".`);
  const [int, frac = ""] = raw.split(".");
  const padded = frac.padEnd(3, "0");
  let cents = Number(int) * 100 + Number(padded.slice(0, 2));
  if (padded[2] >= "5") cents += 1;
  return cents;
}

type Node = Record<string, unknown>;
const asNode = (v: unknown): Node | undefined => (v && typeof v === "object" && !Array.isArray(v) ? (v as Node) : undefined);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

export function parseNfeXml(xml: string): ParsedNfe {
  if (!xml || !xml.trim()) throw new NfeParseError("EMPTY", NFE_ERROR_MESSAGES.EMPTY);
  if (xml.length > MAX_CHARS) throw new NfeParseError("TOO_LARGE", NFE_ERROR_MESSAGES.TOO_LARGE);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new NfeParseError("DOCTYPE_FORBIDDEN", NFE_ERROR_MESSAGES.DOCTYPE_FORBIDDEN);
  if (XMLValidator.validate(xml) !== true) throw new NfeParseError("NOT_NFE", NFE_ERROR_MESSAGES.NOT_NFE);

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    removeNSPrefix: true,
    // Tudo texto: "000123" não pode virar 123 e valores não passam por float.
    parseTagValue: false,
    parseAttributeValue: false,
    processEntities: false,
    isArray: (name) => name === "det",
  });
  const doc = asNode(parser.parse(xml));
  const proc = asNode(doc?.nfeProc);
  const root = asNode(proc?.NFe) ?? asNode(doc?.NFe);
  const inf = asNode(root?.infNFe);
  if (!inf) throw new NfeParseError("NOT_NFE", NFE_ERROR_MESSAGES.NOT_NFE);

  const ide = asNode(inf.ide);
  if (str(ide?.mod) !== "55") throw new NfeParseError("NOT_MODEL_55", NFE_ERROR_MESSAGES.NOT_MODEL_55);

  const protKey = str(asNode(asNode(proc?.protNFe)?.infProt)?.chNFe);
  const accessKey = protKey || str(inf["@_Id"]).replace(/^NFe/, "");
  if (!/^\d{44}$/.test(accessKey)) throw new NfeParseError("INVALID_KEY", NFE_ERROR_MESSAGES.INVALID_KEY);

  const issued = str(ide?.dhEmi) || str(ide?.dEmi);
  const issuedOn = /^(\d{4}-\d{2}-\d{2})/.exec(issued)?.[1];
  if (!issuedOn) throw new NfeParseError("INVALID_VALUE", "Data de emissão inválida.");

  const emit = asNode(inf.emit);
  const supplier = { cnpj: str(emit?.CNPJ) || str(emit?.CPF), name: str(emit?.xNome) };
  if (!supplier.cnpj) throw new NfeParseError("INVALID_VALUE", "A nota não informa o CNPJ do emitente.");

  const dets = (inf.det as unknown[] | undefined) ?? [];
  if (dets.length === 0) throw new NfeParseError("NO_ITEMS", NFE_ERROR_MESSAGES.NO_ITEMS);

  const items = dets.map((det, index): NfeItem => {
    const d = asNode(det);
    const prod = asNode(d?.prod);
    if (!prod) throw new NfeParseError("INVALID_VALUE", `Item ${index + 1} sem dados do produto.`);
    const qty = Number(str(prod.qCom));
    if (!Number.isFinite(qty) || qty <= 0) throw new NfeParseError("INVALID_VALUE", `Quantidade inválida no item ${index + 1}.`);
    return {
      lineNumber: Number(str(d?.["@_nItem"])) || index + 1,
      code: str(prod.cProd),
      name: str(prod.xProd),
      unit: str(prod.uCom),
      qty,
      unitPrice: Number(str(prod.vUnCom)) || 0,
      totalCents: decimalToCents(str(prod.vProd)),
    };
  });

  const total = asNode(asNode(inf.total)?.ICMSTot);
  return {
    accessKey,
    number: str(ide?.nNF),
    series: str(ide?.serie),
    issuedOn,
    supplier,
    totalCents: decimalToCents(str(total?.vNF)),
    items,
  };
}
