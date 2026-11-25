import { describe, expect, it, vi } from "vitest";

import {
  extractReceipt,
  extractReceiptFromText,
  GeminiReceiptProvider,
  isSefazUrl,
  parseSefazHtml,
  parseVisionJson,
  type ExtractedReceipt,
  type ReceiptVisionProvider,
} from "./receipt-ocr";

const SEFAZ_HTML = `
<html><body>
<div id="u20" class="txtTopo">SUPERMERCADO BOM PRECO LTDA</div>
<div class="text">CNPJ:&nbsp;12.345.678/0001-90</div>
<table id="tabResult">
<tr id="Item + 1"><td valign="top"><span class="txtTit">QUEIJO MUSSARELA KG</span>
<span class="RCod">(Código: 789001 )</span>
<span class="Rqtd"><strong>Qtde.:</strong>2,5000</span>
<span class="RUN"><strong>UN: </strong>KG</span>
<span class="RvlUnit"><strong>Vl. Unit.:</strong>&nbsp;38,9000</span></td>
<td class="txtTit noWrap">Vl. Total<br/><span class="valor">97,25</span></td></tr>
<tr id="Item + 2"><td valign="top"><span class="txtTit">SABONETE &amp; CIA</span>
<span class="Rqtd"><strong>Qtde.:</strong>1,0000</span>
<span class="RUN"><strong>UN: </strong>UN</span>
<span class="RvlUnit"><strong>Vl. Unit.:</strong>&nbsp;3,50</span></td>
<td class="txtTit noWrap"><span class="valor">3,50</span></td></tr>
</table>
<div id="totalNota"><label>Valor total R$</label><span class="totalNumb txtMax">1.100,75</span></div>
<ul><li><strong> Emissão: </strong>20/11/2026 14:32:11 - Via Consumidor</li></ul>
</body></html>`;

describe("parseSefazHtml", () => {
  it("extrai emitente, CNPJ, data, total e itens", () => {
    const r = parseSefazHtml(SEFAZ_HTML)!;
    expect(r.merchantName).toBe("SUPERMERCADO BOM PRECO LTDA");
    expect(r.merchantCnpj).toBe("12345678000190");
    expect(r.date).toBe("2026-11-20");
    expect(r.totalCents).toBe(110_075);
    expect(r.items).toEqual([
      { name: "QUEIJO MUSSARELA KG", qty: 2.5, unit: "KG", unitCents: 3890, totalCents: 9725, code: "789001" },
      { name: "SABONETE & CIA", qty: 1, unit: "UN", unitCents: 350, totalCents: 350 },
    ]);
  });
  it("devolve null quando a página não tem itens (captcha, layout desconhecido)", () => {
    expect(parseSefazHtml("<html><body>Digite o captcha</body></html>")).toBeNull();
  });
});

describe("parseVisionJson", () => {
  it("lê JSON puro e com cerca de markdown, em centavos inteiros", () => {
    const json = { merchantName: "Padaria Z", date: "2026-11-18", totalCents: 1550, items: [{ name: "Pão", qty: 10, unit: "un", unitPriceCents: 155, totalCents: 1550 }] };
    for (const text of [JSON.stringify(json), "```json\n" + JSON.stringify(json) + "\n```"]) {
      expect(parseVisionJson(text)).toEqual({
        merchantName: "Padaria Z",
        merchantCnpj: null,
        date: "2026-11-18",
        totalCents: 1550,
        items: [{ name: "Pão", qty: 10, unit: "UN", unitCents: 155, totalCents: 1550 }],
      });
    }
  });
  it("aceita data brasileira, calcula total do item e do recibo quando faltam", () => {
    const r = parseVisionJson(JSON.stringify({ merchantName: "X", date: "05/11/2026", items: [{ name: "A", qty: 2, unitPriceCents: 300 }, { name: "B", qty: 1, totalCents: 400 }] }))!;
    expect(r.date).toBe("2026-11-05");
    expect(r.items.map((i) => i.totalCents)).toEqual([600, 400]);
    expect(r.totalCents).toBe(1000);
  });
  it("rejeita lixo, JSON sem itens e itens inválidos", () => {
    expect(parseVisionJson("não sei")).toBeNull();
    expect(parseVisionJson(JSON.stringify({ merchantName: "X", items: [] }))).toBeNull();
    expect(parseVisionJson(JSON.stringify({ merchantName: "X", items: [{ name: "", qty: 1, totalCents: 100 }] }))).toBeNull();
  });
});

describe("isSefazUrl — só buscamos páginas públicas de governo", () => {
  it("aceita hosts .gov.br de fazenda/nfce e recusa o resto (SSRF)", () => {
    expect(isSefazUrl("https://www.fazenda.pr.gov.br/nfce/qrcode?p=123")).toBe(true);
    expect(isSefazUrl("https://www.nfce.fazenda.sp.gov.br/qrcode?p=1")).toBe(true);
    expect(isSefazUrl("http://nfce.sefaz.pe.gov.br/x")).toBe(true);
    expect(isSefazUrl("https://evil.com/nfce/fazenda.gov.br")).toBe(false);
    expect(isSefazUrl("https://fazenda.gov.br.evil.com/x")).toBe(false);
    expect(isSefazUrl("http://127.0.0.1/nfce")).toBe(false);
    expect(isSefazUrl("ftp://nfce.fazenda.pr.gov.br/x")).toBe(false);
    expect(isSefazUrl("texto qualquer")).toBe(false);
    expect(isSefazUrl("https://www.google.com.br/")).toBe(false);
  });
});

const IMG = { buffer: Buffer.from("fake"), mimeType: "image/jpeg" };
const VISION_RECEIPT: ExtractedReceipt = { merchantName: "Recibo", merchantCnpj: null, date: "2026-11-01", totalCents: 100, items: [{ name: "A", qty: 1, unit: "UN", unitCents: 100, totalCents: 100 }] };

describe("extractReceipt — QR da SEFAZ primeiro, visão como reserva", () => {
  it("QR válido + página lida: não chama a IA", async () => {
    const vision: ReceiptVisionProvider = { extract: vi.fn() };
    const r = await extractReceipt(IMG, {
      decodeQr: () => "https://www.fazenda.pr.gov.br/nfce/qrcode?p=1",
      fetchPage: async () => SEFAZ_HTML,
      vision,
    });
    expect(r).toMatchObject({ ok: true, method: "SEFAZ_QR" });
    expect(vision.extract).not.toHaveBeenCalled();
  });
  it("sem QR: usa a IA", async () => {
    const vision: ReceiptVisionProvider = { extract: vi.fn(async () => VISION_RECEIPT) };
    const r = await extractReceipt(IMG, { decodeQr: () => null, fetchPage: vi.fn(), vision });
    expect(r).toEqual({ ok: true, method: "VISION_AI", receipt: VISION_RECEIPT });
  });
  it("QR de host não permitido: não busca a página e cai na IA", async () => {
    const fetchPage = vi.fn();
    const vision: ReceiptVisionProvider = { extract: async () => VISION_RECEIPT };
    const r = await extractReceipt(IMG, { decodeQr: () => "https://evil.com/nfce", fetchPage, vision });
    expect(fetchPage).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ok: true, method: "VISION_AI" });
  });
  it("busca falha ou página ilegível: cai na IA", async () => {
    const vision: ReceiptVisionProvider = { extract: async () => VISION_RECEIPT };
    const url = "https://www.fazenda.pr.gov.br/nfce/qrcode?p=1";
    expect(await extractReceipt(IMG, { decodeQr: () => url, fetchPage: async () => { throw new Error("timeout"); }, vision })).toMatchObject({ method: "VISION_AI" });
    expect(await extractReceipt(IMG, { decodeQr: () => url, fetchPage: async () => "<html>captcha</html>", vision })).toMatchObject({ method: "VISION_AI" });
  });
  it("sem QR e sem IA (ou IA falha): erro explícito", async () => {
    expect(await extractReceipt(IMG, { decodeQr: () => null, fetchPage: vi.fn(), vision: null })).toEqual({ ok: false, reason: "UNREADABLE" });
    const broken: ReceiptVisionProvider = { extract: async () => { throw new Error("503"); } };
    expect(await extractReceipt(IMG, { decodeQr: () => null, fetchPage: vi.fn(), vision: broken })).toEqual({ ok: false, reason: "UNREADABLE" });
  });
});

describe("extractReceiptFromText — compra descrita em texto", () => {
  const receipt: ExtractedReceipt = { merchantName: "", merchantCnpj: null, date: null, totalCents: 4000, items: [{ name: "queijo", qty: 2, unit: "KG", unitCents: 2000, totalCents: 4000 }] };
  it("usa o provedor de texto", async () => {
    const extractText = vi.fn(async () => receipt);
    const r = await extractReceiptFromText("queijo 2kg R$ 40", { extract: vi.fn(), extractText });
    expect(r).toEqual({ ok: true, method: "VISION_AI", receipt });
    expect(extractText).toHaveBeenCalledWith("queijo 2kg R$ 40");
  });
  it("sem provedor, sem suporte a texto, resposta vazia ou erro: UNREADABLE", async () => {
    expect(await extractReceiptFromText("x 1", null)).toEqual({ ok: false, reason: "UNREADABLE" });
    expect(await extractReceiptFromText("x 1", { extract: vi.fn() })).toEqual({ ok: false, reason: "UNREADABLE" });
    expect(await extractReceiptFromText("x 1", { extract: vi.fn(), extractText: async () => null })).toEqual({ ok: false, reason: "UNREADABLE" });
    expect(await extractReceiptFromText("x 1", { extract: vi.fn(), extractText: async () => { throw new Error("503"); } })).toEqual({ ok: false, reason: "UNREADABLE" });
  });
});

describe("GeminiReceiptProvider", () => {
  it("manda a imagem em base64 com saída JSON e converte a resposta", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ merchantName: "Recibo", date: "2026-11-01", totalCents: 100, items: [{ name: "A", qty: 1, unit: "UN", unitPriceCents: 100, totalCents: 100 }] }) }] } }] }), { status: 200 }),
    );
    const provider = new GeminiReceiptProvider({ apiKey: "k", models: ["m1"], fetchImpl: fetchMock as unknown as typeof fetch });
    const r = await provider.extract(IMG);
    expect(r?.items[0].name).toBe("A");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("generativelanguage.googleapis.com");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("k");
    const body = JSON.parse(init.body as string);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.contents[0].parts[1].inlineData).toEqual({ mimeType: "image/jpeg", data: Buffer.from("fake").toString("base64") });
  });
  it("texto: manda a mensagem (não imagem) com a regra de preço unitário x total", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ merchantName: "", items: [{ name: "queijo", qty: 2, unit: "kg", totalCents: 4000 }, { name: "agua sem gas", qty: 10, unit: "un", unitPriceCents: 140 }] }) }] } }] }), { status: 200 }),
    );
    const provider = new GeminiReceiptProvider({ apiKey: "k", models: ["m1"], fetchImpl: fetchMock as unknown as typeof fetch });
    const r = await provider.extractText("queijo 2kg R$ 40, agua sem gas 1,40R$ 10un.");
    expect(r?.items.map((i) => [i.name, i.qty, i.unit, i.totalCents])).toEqual([["queijo", 2, "KG", 4000], ["agua sem gas", 10, "UN", 1400]]);
    expect(r?.totalCents).toBe(5400);
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    const parts = body.contents[0].parts;
    expect(parts.some((p: { inlineData?: unknown }) => p.inlineData)).toBe(false);
    expect(parts.map((p: { text?: string }) => p.text).join("\n")).toContain("queijo 2kg R$ 40, agua sem gas 1,40R$ 10un.");
    expect(parts[0].text).toMatch(/unitári/i);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
  });
  it("HTTP de erro em todos os modelos vira exceção (o chamador cai no erro amigável)", async () => {
    const provider = new GeminiReceiptProvider({ apiKey: "k", models: ["a", "b"], retryDelayMs: 0, fetchImpl: (async () => new Response("x", { status: 500 })) as typeof fetch });
    await expect(provider.extract(IMG)).rejects.toThrow();
  });

  const OK_BODY = JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ merchantName: "", items: [{ name: "queijo", qty: 2, unit: "kg", totalCents: 4000 }] }) }] } }] });

  it("modelo desativado (404) ou em pico (503): passa para o próximo modelo", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes("velho:")) return new Response("no longer available", { status: 404 });
      if (url.includes("lotado:")) return new Response("high demand", { status: 503 });
      return new Response(OK_BODY, { status: 200 });
    });
    const provider = new GeminiReceiptProvider({ apiKey: "k", models: ["velho", "lotado", "bom"], retryDelayMs: 0, fetchImpl: fetchMock as unknown as typeof fetch });
    const r = await provider.extractText("queijo 2kg R$ 40");
    expect(r?.items[0].name).toBe("queijo");
    expect(calls.map((u) => u.match(/models\/([^:]+):/)?.[1])).toEqual(["velho", "lotado", "bom"]);
  });

  it("chave principal sem acesso: tenta a reserva (e só ela vê a chave certa no header)", async () => {
    const seen: string[] = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const key = (init?.headers as Record<string, string>)["x-goog-api-key"];
      seen.push(key);
      return key === "reserva" ? new Response(OK_BODY, { status: 200 }) : new Response("quota", { status: 429 });
    });
    const provider = new GeminiReceiptProvider({ apiKeys: ["principal", "reserva"], models: ["m1"], fetchImpl: fetchMock as unknown as typeof fetch });
    expect((await provider.extractText("queijo 2kg R$ 40"))?.items).toHaveLength(1);
    expect(seen).toEqual(["principal", "reserva"]);
  });

  it("resposta 200 sem itens utilizáveis não força nova tentativa: devolve null", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ merchantName: "", items: [] }) }] } }] }), { status: 200 }));
    const provider = new GeminiReceiptProvider({ apiKey: "k", models: ["m1", "m2"], fetchImpl: fetchMock as unknown as typeof fetch });
    expect(await provider.extractText("blá 1")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("pico de demanda em todos os modelos: segunda rodada pega quando o Google se recupera", async () => {
    let n = 0;
    const fetchMock = vi.fn(async () => (++n <= 2 ? new Response("high demand", { status: 503 }) : new Response(OK_BODY, { status: 200 })));
    const provider = new GeminiReceiptProvider({ apiKey: "k", models: ["p1", "p2"], retryDelayMs: 0, fetchImpl: fetchMock as unknown as typeof fetch });
    expect((await provider.extractText("queijo 2kg R$ 40"))?.items).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("erro 400 (pedido inválido) não troca de modelo nem repete: falha na hora", async () => {
    const fetchMock = vi.fn(async () => new Response("bad", { status: 400 }));
    const provider = new GeminiReceiptProvider({ apiKey: "k", models: ["m1", "m2"], fetchImpl: fetchMock as unknown as typeof fetch });
    await expect(provider.extractText("x 1")).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(2); // cada modelo tentado uma vez; 400 nunca é repetido no mesmo
  });
});
