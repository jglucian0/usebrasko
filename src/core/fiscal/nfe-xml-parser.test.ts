import { describe, expect, it } from "vitest";

import { decimalToCents, NfeParseError, parseNfeXml } from "./nfe-xml-parser";

const KEY = "35260512345678000195550010000012341000012345";

type Det = { n: number; cProd: string; xProd: string; uCom: string; qCom: string; vUnCom: string; vProd: string };
const DETS: Det[] = [
  { n: 1, cProd: "CARNE01", xProd: "HAMBURGUER BOVINO 120G", uCom: "CX", qCom: "2.0000", vUnCom: "180.0000000000", vProd: "360.00" },
  { n: 2, cProd: "QJ-FAT", xProd: "QUEIJO MUSSARELA FATIADO", uCom: "KG", qCom: "5.2500", vUnCom: "38.9000", vProd: "204.23" },
  { n: 3, cProd: "COCA2L", xProd: "REFRIGERANTE 2L", uCom: "UN", qCom: "12.0000", vUnCom: "7.5000", vProd: "90.00" },
];

function nfe(opts: { dets?: Det[]; key?: string; wrap?: boolean; model?: string; vNF?: string; extra?: string } = {}): string {
  const dets = opts.dets ?? DETS;
  const key = opts.key ?? KEY;
  const items = dets
    .map(
      (d) => `<det nItem="${d.n}"><prod><cProd>${d.cProd}</cProd><cEAN>SEM GTIN</cEAN><xProd>${d.xProd}</xProd><NCM>02023000</NCM><CFOP>5102</CFOP><uCom>${d.uCom}</uCom><qCom>${d.qCom}</qCom><vUnCom>${d.vUnCom}</vUnCom><vProd>${d.vProd}</vProd></prod></det>`,
    )
    .join("");
  const inf = `<infNFe versao="4.00" Id="NFe${key}"><ide><mod>${opts.model ?? "55"}</mod><serie>1</serie><nNF>1234</nNF><dhEmi>2026-05-10T14:30:00-03:00</dhEmi></ide><emit><CNPJ>12345678000195</CNPJ><xNome>DISTRIBUIDORA BOM SABOR LTDA</xNome></emit>${items}<total><ICMSTot><vProd>654.23</vProd><vNF>${opts.vNF ?? "654.23"}</vNF></ICMSTot></total></infNFe>`;
  const body = `<NFe xmlns="http://www.portalfiscal.inf.br/nfe">${inf}</NFe>`;
  if (opts.wrap === false) return `<?xml version="1.0" encoding="UTF-8"?>${body}`;
  return `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">${body}<protNFe versao="4.00"><infProt><chNFe>${key}</chNFe><nProt>135260000000001</nProt></infProt></protNFe></nfeProc>`;
}

describe("decimalToCents", () => {
  it("converte string decimal sem passar por float", () => {
    expect(decimalToCents("360.00")).toBe(36_000);
    expect(decimalToCents("204.23")).toBe(20_423);
    expect(decimalToCents("0.1")).toBe(10);
    expect(decimalToCents("1234")).toBe(123_400);
  });
  it("arredonda a terceira casa em diante", () => {
    expect(decimalToCents("10.005")).toBe(1_001);
    expect(decimalToCents("10.004")).toBe(1_000);
  });
  it("recusa lixo", () => {
    expect(() => decimalToCents("abc")).toThrow(NfeParseError);
    expect(() => decimalToCents("-5.00")).toThrow(NfeParseError);
    expect(() => decimalToCents("")).toThrow(NfeParseError);
  });
});

describe("parseNfeXml — nota completa (nfeProc)", () => {
  const n = parseNfeXml(nfe());

  it("extrai os dados da nota", () => {
    expect(n.accessKey).toBe(KEY);
    expect(n.number).toBe("1234");
    expect(n.issuedOn).toBe("2026-05-10");
    expect(n.totalCents).toBe(65_423);
  });
  it("extrai o emitente", () => {
    expect(n.supplier).toEqual({ cnpj: "12345678000195", name: "DISTRIBUIDORA BOM SABOR LTDA" });
  });
  it("extrai todos os itens, na ordem", () => {
    expect(n.items).toHaveLength(3);
    expect(n.items[0]).toMatchObject({ lineNumber: 1, code: "CARNE01", name: "HAMBURGUER BOVINO 120G", unit: "CX", qty: 2, totalCents: 36_000 });
    expect(n.items[1]).toMatchObject({ lineNumber: 2, code: "QJ-FAT", unit: "KG", qty: 5.25, totalCents: 20_423 });
    expect(n.items[2]).toMatchObject({ lineNumber: 3, code: "COCA2L", unit: "UN", qty: 12, totalCents: 9_000 });
  });
  it("itens somam o total dos produtos", () => {
    expect(n.items.reduce((s, i) => s + i.totalCents, 0)).toBe(65_423);
  });
});

describe("parseNfeXml — variações", () => {
  it("nota com um único item (det não vira array)", () => {
    const n = parseNfeXml(nfe({ dets: [DETS[0]], vNF: "360.00" }));
    expect(n.items).toHaveLength(1);
  });
  it("sem o envelope nfeProc: pega a chave do Id do infNFe", () => {
    const n = parseNfeXml(nfe({ wrap: false }));
    expect(n.accessKey).toBe(KEY);
    expect(n.items).toHaveLength(3);
  });
  it("código de produto numérico continua texto (zeros à esquerda preservados)", () => {
    const n = parseNfeXml(nfe({ dets: [{ ...DETS[0], cProd: "000123" }] }));
    expect(n.items[0].code).toBe("000123");
  });
  it("cabeçalho vNF diferente da soma (frete/desconto) é preservado", () => {
    expect(parseNfeXml(nfe({ vNF: "700.00" })).totalCents).toBe(70_000);
  });
});

describe("parseNfeXml — rejeições", () => {
  const code = (xml: string) => {
    try {
      parseNfeXml(xml);
    } catch (e) {
      return e instanceof NfeParseError ? e.code : "OTHER";
    }
    return "NONE";
  };
  it("vazio", () => expect(code("   ")).toBe("EMPTY"));
  it("não é XML de NF-e", () => expect(code("<html><body>oi</body></html>")).toBe("NOT_NFE"));
  it("XML quebrado", () => expect(code("<NFe><infNFe>")).toBe("NOT_NFE"));
  it("modelo diferente de 55 (NFC-e)", () => expect(code(nfe({ model: "65" }))).toBe("NOT_MODEL_55"));
  it("chave inválida", () => expect(code(nfe({ key: "123" }))).toBe("INVALID_KEY"));
  it("nota sem itens", () => expect(code(nfe({ dets: [] }))).toBe("NO_ITEMS"));
  it("DOCTYPE/entidades externas são proibidos (XXE / billion laughs)", () => {
    const evil = `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]>${nfe()}`;
    expect(code(evil)).toBe("DOCTYPE_FORBIDDEN");
  });
  it("arquivo grande demais", () => expect(code("<a>" + "x".repeat(3_000_000) + "</a>")).toBe("TOO_LARGE"));
});
