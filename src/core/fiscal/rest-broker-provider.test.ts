import { describe, expect, it } from "vitest";

import type { FiscalOrderData, FiscalTaxContext } from "./provider";
import { RestFiscalBrokerProvider } from "./rest-broker-provider";

const tax: FiscalTaxContext = { taxRegime: "SIMPLES_NACIONAL", csosnDefault: "102", ncmDefault: "21069090", series: 1, environment: "HOMOLOGACAO" };

const order: FiscalOrderData = {
  fiscalId: "fd-1",
  orderId: "o-1",
  orderNumber: 42,
  items: [
    { name: "X-Burger", quantity: 2, unitPriceCents: 2500, totalCents: 5000, csosn: "102", cfop: "5102", ncm: "21069090" },
    { name: "Cerveja Long Neck", quantity: 1, unitPriceCents: 1000, totalCents: 1000, csosn: "500", cfop: "5405", ncm: "22030000" },
  ],
  subtotalCents: 6000,
  deliveryFeeCents: 500,
  discountCents: 100,
  totalCents: 6400,
  paymentMethod: "PIX",
  customerCpf: "12345678909",
  customerName: "Maria",
};

type Call = { url: string; init: RequestInit };

function fakeFetch(responses: { status: number; body: unknown }[]) {
  const calls: Call[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = responses.shift() ?? { status: 500, body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const make = (f: typeof fetch) => new RestFiscalBrokerProvider({ baseUrl: "https://api.broker.test/", token: "tok123", fetchImpl: f });

describe("RestFiscalBrokerProvider.emitNfce", () => {
  it("envia POST com referência = fiscalId, autenticação Basic e itens com CSOSN/CFOP/NCM", async () => {
    const { fn, calls } = fakeFetch([{ status: 202, body: { status: "processando_autorizacao" } }]);
    await make(fn).emitNfce(order, tax);
    expect(calls[0].url).toBe("https://api.broker.test/v2/nfce?ref=fd-1");
    expect(calls[0].init.method).toBe("POST");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Basic ${btoa("tok123:")}`);
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.itens).toHaveLength(2);
    expect(body.itens[0]).toMatchObject({ numero_item: 1, descricao: "X-Burger", quantidade_comercial: 2, valor_unitario_comercial: "25.00", valor_bruto: "50.00", icms_situacao_tributaria: "102", cfop: "5102", codigo_ncm: "21069090" });
    expect(body.itens[1]).toMatchObject({ icms_situacao_tributaria: "500", cfop: "5405" });
    expect(body.formas_pagamento[0]).toMatchObject({ forma_pagamento: "17", valor_pagamento: "64.00" });
    expect(body.cpf_destinatario).toBe("12345678909");
    expect(body.valor_desconto).toBe("1.00");
    expect(body.valor_frete).toBe("5.00");
  });

  it("autorizada: devolve número, série, chave e links absolutos", async () => {
    const { fn } = fakeFetch([
      {
        status: 201,
        body: { status: "autorizado", numero: "123", serie: "1", chave_nfe: "NFe" + "1".repeat(44), caminho_xml_nota_fiscal: "/arquivos/x.xml", caminho_danfe: "/arquivos/x.html" },
      },
    ]);
    const r = await make(fn).emitNfce(order, tax);
    expect(r).toEqual({
      status: "AUTHORIZED",
      number: 123,
      series: 1,
      accessKey: "1".repeat(44),
      xmlUrl: "https://api.broker.test/arquivos/x.xml",
      danfeUrl: "https://api.broker.test/arquivos/x.html",
    });
  });

  it("rejeição SEFAZ: REJECTED com a mensagem", async () => {
    const { fn } = fakeFetch([{ status: 201, body: { status: "erro_autorizacao", status_sefaz: "539", mensagem_sefaz: "Rejeicao: duplicidade de NF-e" } }]);
    const r = await make(fn).emitNfce(order, tax);
    expect(r).toEqual({ status: "REJECTED", errorMessage: "539 — Rejeicao: duplicidade de NF-e" });
  });

  it("422 do broker (dados inválidos): REJECTED com a mensagem dele", async () => {
    const { fn } = fakeFetch([{ status: 422, body: { codigo: "requisicao_invalida", mensagem: "NCM inválido" } }]);
    const r = await make(fn).emitNfce(order, tax);
    expect(r).toEqual({ status: "REJECTED", errorMessage: "NCM inválido" });
  });

  it("processando: PENDING", async () => {
    const { fn } = fakeFetch([{ status: 202, body: { status: "processando_autorizacao" } }]);
    expect(await make(fn).emitNfce(order, tax)).toEqual({ status: "PENDING" });
  });

  it("erro 5xx / token inválido: lança (o fluxo mantém PENDING e tenta de novo)", async () => {
    await expect(make(fakeFetch([{ status: 503, body: {} }]).fn).emitNfce(order, tax)).rejects.toThrow();
    await expect(make(fakeFetch([{ status: 401, body: { codigo: "permissao_negada" } }]).fn).emitNfce(order, tax)).rejects.toThrow(/401/);
  });

  it("nunca vaza o token na mensagem de erro", async () => {
    try {
      await make(fakeFetch([{ status: 500, body: { mensagem: "falhou tok123" } }]).fn).emitNfce(order, tax);
    } catch (e) {
      expect(String((e as Error).message)).not.toContain("tok123");
    }
  });
});

describe("RestFiscalBrokerProvider.consultStatus / cancelNfce", () => {
  it("consulta: GET /v2/nfce/{ref} e mapeia cancelado", async () => {
    const { fn, calls } = fakeFetch([{ status: 200, body: { status: "cancelado" } }]);
    const r = await make(fn).consultStatus("fd-1");
    expect(calls[0].url).toBe("https://api.broker.test/v2/nfce/fd-1");
    expect(calls[0].init.method).toBe("GET");
    expect(r.status).toBe("CANCELLED");
  });

  it("cancelamento: DELETE com justificativa", async () => {
    const { fn, calls } = fakeFetch([{ status: 200, body: { status: "cancelado" } }]);
    const r = await make(fn).cancelNfce("fd-1", "Pedido lançado em duplicidade");
    expect(calls[0].init.method).toBe("DELETE");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ justificativa: "Pedido lançado em duplicidade" });
    expect(r).toEqual({ status: "CANCELLED" });
  });

  it("cancelamento recusado: REJECTED com o motivo", async () => {
    const { fn } = fakeFetch([{ status: 200, body: { status: "erro_cancelamento", mensagem_sefaz: "Prazo excedido" } }]);
    expect(await make(fn).cancelNfce("fd-1", "Pedido lançado em duplicidade")).toEqual({ status: "REJECTED", errorMessage: "Prazo excedido" });
  });
});
