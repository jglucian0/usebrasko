import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const r2 = vi.hoisted(() => ({ range: vi.fn() }));
vi.mock("./r2", () => ({ fetchMediaObjectRange: r2.range }));

import { IMAGE_NOT_FOUND, IMAGE_NOT_VALID, IMAGE_UNREACHABLE, verifyMediaImage } from "./verify-image";

const URL_OK = "https://cdn.usebrasko.com.br/11111111-1111-4111-8111-111111111111/logo/a.png";
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(1)]);

const respond =
  (body: Uint8Array | string, status = 206) =>
  async (_url?: string, _init?: RequestInit) =>
    new Response(typeof body === "string" ? body : new Blob([body as BlobPart]), { status });

beforeEach(() => vi.stubEnv("R2_PUBLIC_URL", "https://cdn.usebrasko.com.br"));
afterEach(() => vi.unstubAllEnvs());

describe("verifyMediaImage", () => {
  it("imagem de verdade passa, lendo só o começo, sem seguir redirecionamento", async () => {
    const spy = vi.fn(respond(PNG));
    expect(await verifyMediaImage(URL_OK, { fetch: spy as never })).toEqual({ ok: true });
    const init = spy.mock.calls[0][1] as RequestInit;
    expect(init.redirect).toBe("manual");
    expect((init.headers as Record<string, string>).Range).toBe("bytes=0-31");
  });

  it("HTML renomeado para .png é recusado", async () => {
    const html = respond("<!DOCTYPE html><script>alert(1)</script>", 200);
    expect(await verifyMediaImage(URL_OK, { fetch: html as never })).toEqual({ ok: false, error: IMAGE_NOT_VALID });
  });

  it("arquivo inexistente (envio não concluiu) é recusado com mensagem própria", async () => {
    expect(await verifyMediaImage(URL_OK, { fetch: respond("", 404) as never })).toEqual({ ok: false, error: IMAGE_NOT_FOUND });
  });

  it("falha de rede, prazo estourado ou erro do servidor NEGAM (pedem para tentar de novo)", async () => {
    const boom = async () => {
      throw new Error("rede");
    };
    expect(await verifyMediaImage(URL_OK, { fetch: boom as never })).toEqual({ ok: false, error: IMAGE_UNREACHABLE });
    expect(await verifyMediaImage(URL_OK, { fetch: respond("", 500) as never })).toEqual({ ok: false, error: IMAGE_UNREACHABLE });
  });

  it("segue redirecionamento para outro host de mídia aceito, mas não para fora", async () => {
    const to = (location: string) => async () => new Response(null, { status: 301, headers: { location } });
    let n = 0;
    const hop = async () => (n++ === 0 ? await to("https://cdn.usebrasko.com.br/b.png")() : new Response(new Blob([PNG as BlobPart]), { status: 206 }));
    expect(await verifyMediaImage(URL_OK, { fetch: hop as never })).toEqual({ ok: true });
    expect(await verifyMediaImage(URL_OK, { fetch: to("https://evil.example/x.png") as never })).toEqual({ ok: false, error: IMAGE_UNREACHABLE });
  });

  it("tenta de novo após falha de rede passageira", async () => {
    let n = 0;
    const flaky = async () => {
      if (n++ === 0) throw new Error("timeout");
      return new Response(new Blob([PNG as BlobPart]), { status: 206 });
    };
    expect(await verifyMediaImage(URL_OK, { fetch: flaky as never })).toEqual({ ok: true });
  });

  it("sem fetch injetado, lê direto no bucket pela chave (sem passar pelo CDN)", async () => {
    r2.range.mockReset().mockResolvedValue(new Response(new Blob([PNG as BlobPart]), { status: 206 }));
    expect(await verifyMediaImage(URL_OK)).toEqual({ ok: true });
    expect(r2.range.mock.calls[0][0]).toBe("11111111-1111-4111-8111-111111111111/logo/a.png");
    expect(r2.range.mock.calls[0][1]).toBe("bytes=0-31");

    r2.range.mockReset().mockResolvedValue(new Response("<html>", { status: 206 }));
    expect(await verifyMediaImage(URL_OK)).toEqual({ ok: false, error: IMAGE_NOT_VALID });
  });

  it("endereço que não é do nosso armazenamento não é buscado (outra regra cuida dele)", async () => {
    const spy = vi.fn(respond("<html>"));
    expect(await verifyMediaImage("https://exemplo.com/x.png", { fetch: spy as never })).toEqual({ ok: true });
    expect(await verifyMediaImage("/images/foto.jpg", { fetch: spy as never })).toEqual({ ok: true });
    expect(spy).not.toHaveBeenCalled();
  });
});
