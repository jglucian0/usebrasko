import { describe, expect, it } from "vitest";

import { OfxParseError, ofxAmountToCents, ofxDateToIso, parseOfx } from "./ofx-parser";

const SGML = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
CHARSET:1252

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>0341
<ACCTID>12345-6
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20260301000000[-3:BRT]
<DTEND>20260331235959[-3:BRT]
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260302120000[-3:BRT]
<TRNAMT>1234.56
<FITID>A1
<MEMO>PIX RECEBIDO JOAO
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260305
<TRNAMT>-89,90
<FITID>A2
<MEMO>TARIFA PACOTE &amp; SERVICOS
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260305
<TRNAMT>-89.90
<FITID>A2
<MEMO>REPETIDA
</STMTTRN>
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>0260</BANKID><ACCTID>998877</ACCTID></BANKACCTFROM>
<BANKTRANLIST><DTSTART>20260101</DTSTART><DTEND>20260131</DTEND>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260110</DTPOSTED><TRNAMT>-1000.00</TRNAMT><FITID>uuid-1</FITID><MEMO>Compra</MEMO></STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

describe("ofxDateToIso", () => {
  it("aceita YYYYMMDD e variantes com hora/fuso", () => {
    expect(ofxDateToIso("20260302")).toBe("2026-03-02");
    expect(ofxDateToIso("20260302120000")).toBe("2026-03-02");
    expect(ofxDateToIso("20260302120000.000[-3:BRT]")).toBe("2026-03-02");
  });
  it("rejeita data inexistente ou lixo", () => {
    expect(ofxDateToIso("20260231")).toBeNull();
    expect(ofxDateToIso("abc")).toBeNull();
    expect(ofxDateToIso("")).toBeNull();
  });
});

describe("ofxAmountToCents", () => {
  it("positivo e negativo, ponto ou vírgula", () => {
    expect(ofxAmountToCents("1234.56")).toBe(123456);
    expect(ofxAmountToCents("-89.90")).toBe(-8990);
    expect(ofxAmountToCents("-89,90")).toBe(-8990);
    expect(ofxAmountToCents("+10")).toBe(1000);
    expect(ofxAmountToCents("0.1")).toBe(10);
  });
  it("milhar e decimal juntos: o último separador é o decimal", () => {
    expect(ofxAmountToCents("-1.234,56")).toBe(-123456);
    expect(ofxAmountToCents("1,234.56")).toBe(123456);
  });
  it("não usa float (sem erro de arredondamento)", () => {
    expect(ofxAmountToCents("19.99")).toBe(1999);
    expect(ofxAmountToCents("1.005")).toBeNull();
  });
  it("rejeita lixo", () => {
    expect(ofxAmountToCents("abc")).toBeNull();
    expect(ofxAmountToCents("")).toBeNull();
  });
});

describe("parseOfx", () => {
  it("lê banco, conta, período e transações de um OFX SGML (sem tags de fechamento)", () => {
    const r = parseOfx(SGML);
    expect(r.bankId).toBe("0341");
    expect(r.accountId).toBe("12345-6");
    expect(r.startDate).toBe("2026-03-01");
    expect(r.endDate).toBe("2026-03-31");
    expect(r.transactions[0]).toEqual({
      type: "CREDIT",
      postedDate: "2026-03-02",
      amountCents: 123456,
      fitId: "A1",
      memo: "PIX RECEBIDO JOAO",
    });
    expect(r.transactions[1]).toMatchObject({ type: "DEBIT", postedDate: "2026-03-05", amountCents: -8990, fitId: "A2", memo: "TARIFA PACOTE & SERVICOS" });
  });

  it("deduplica por FITID mantendo a primeira ocorrência e conta as repetidas", () => {
    const r = parseOfx(SGML);
    expect(r.transactions.map((t) => t.fitId)).toEqual(["A1", "A2"]);
    expect(r.duplicatesIgnored).toBe(1);
  });

  it("lê OFX 2 (XML, com tags fechadas)", () => {
    const r = parseOfx(XML);
    expect(r.bankId).toBe("0260");
    expect(r.accountId).toBe("998877");
    expect(r.transactions).toHaveLength(1);
    expect(r.transactions[0]).toMatchObject({ fitId: "uuid-1", amountCents: -100000, postedDate: "2026-01-10" });
  });

  it("descarta transação inválida e informa quantas", () => {
    const bad = SGML.replace("<TRNAMT>1234.56", "<TRNAMT>xx").replace("<FITID>A1", "<FITID>A9");
    const r = parseOfx(bad);
    expect(r.transactions.map((t) => t.fitId)).toEqual(["A2"]);
    expect(r.invalidIgnored).toBe(1);
  });

  it("transação sem FITID é inválida (não dá para deduplicar)", () => {
    const r = parseOfx(SGML.replace("<FITID>A1\n", ""));
    expect(r.transactions.map((t) => t.fitId)).toEqual(["A2"]);
    expect(r.invalidIgnored).toBe(1);
  });

  it("rejeita arquivo que não é OFX", () => {
    expect(() => parseOfx("<html>oi</html>")).toThrow(OfxParseError);
    expect(() => parseOfx("")).toThrow(OfxParseError);
  });

  it("rejeita arquivo sem nenhuma transação", () => {
    expect(() => parseOfx("<OFX><BANKACCTFROM><BANKID>1<ACCTID>2</BANKACCTFROM></OFX>")).toThrow(/transa/i);
  });
});
