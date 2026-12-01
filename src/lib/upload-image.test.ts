import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ toWebp: vi.fn(), verify: vi.fn() }));
vi.mock("@/lib/image-to-webp", () => ({ toWebp: mocks.toWebp, MAX_SIDE_BY_FOLDER: { products: 1600, logo: 512, avatar: 256 } }));
vi.mock("@/lib/verify-image-url", () => ({ verifyImageUrl: mocks.verify }));

import { UPLOAD_FAILED, UPLOAD_NOT_REACHABLE, uploadImage } from "./upload-image";

const PUBLIC_URL = "https://cdn.usebrasko.com.br/t1/logo/novo.webp";
const file = (type = "image/png", size = 1000) => ({ type, size, name: "a.png" }) as unknown as File;
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  mocks.toWebp.mockReset().mockImplementation(async (f: File) => f);
  mocks.verify.mockReset().mockResolvedValue(true);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

function okUpload() {
  fetchMock
    .mockResolvedValueOnce({ ok: true, json: async () => ({ uploadUrl: "https://r2/upload", publicUrl: PUBLIC_URL }) })
    .mockResolvedValueOnce({ ok: true });
}

describe("uploadImage", () => {
  it("envia, confere que a imagem abre e só então devolve o endereço público", async () => {
    okUpload();
    expect(await uploadImage(file(), "logo")).toBe(PUBLIC_URL);
    expect(mocks.verify).toHaveBeenCalledWith(PUBLIC_URL);
  });

  it("padroniza o tamanho conforme a pasta (logo 512, avatar 256, produto 1600)", async () => {
    okUpload();
    await uploadImage(file(), "logo");
    expect(mocks.toWebp.mock.calls[0][1]).toBe(512);
    okUpload();
    await uploadImage(file(), "avatar");
    expect(mocks.toWebp.mock.calls[1][1]).toBe(256);
    okUpload();
    await uploadImage(file(), "products");
    expect(mocks.toWebp.mock.calls[2][1]).toBe(1600);
  });

  it("arquivo enviado mas que NÃO abre no endereço público: erro claro e nada é devolvido para gravar", async () => {
    okUpload();
    mocks.verify.mockResolvedValue(false);
    await expect(uploadImage(file(), "logo")).rejects.toThrow(UPLOAD_NOT_REACHABLE);
  });

  it("falha ao pedir a URL assinada ou ao enviar: mensagem de envio, sem conferir nada", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false });
    await expect(uploadImage(file(), "logo")).rejects.toThrow(UPLOAD_FAILED);
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => ({ uploadUrl: "https://r2/upload", publicUrl: PUBLIC_URL }) })
      .mockResolvedValueOnce({ ok: false });
    await expect(uploadImage(file(), "logo")).rejects.toThrow(UPLOAD_FAILED);
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch")); // CORS ou rede
    await expect(uploadImage(file(), "logo")).rejects.toThrow(UPLOAD_FAILED);
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("recusa tipo e tamanho inválidos antes de qualquer envio", async () => {
    await expect(uploadImage(file("application/pdf"), "logo")).rejects.toThrow(/JPG, PNG/);
    await expect(uploadImage(file("image/png", 6 * 1024 * 1024), "logo")).rejects.toThrow(/5MB/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
