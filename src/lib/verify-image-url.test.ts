import { describe, expect, it, vi } from "vitest";

import { fitWithin, MAX_SIDE_BY_FOLDER } from "./image-to-webp";
import { verifyImageUrl, withAttempt } from "./verify-image-url";

const URL = "https://cdn.usebrasko.com.br/t1/logo/a.webp";
const noWait = async () => undefined;

describe("verifyImageUrl", () => {
  it("abriu de primeira: uma tentativa só, sem esperar", async () => {
    const load = vi.fn().mockResolvedValue(true);
    const sleep = vi.fn(noWait);
    expect(await verifyImageUrl(URL, { load, sleep })).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("o CDN demora um instante: tenta de novo e aceita quando abrir", async () => {
    const load = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await verifyImageUrl(URL, { load, sleep: noWait })).toBe(true);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("nunca abre: desiste depois das tentativas e avisa que não abriu", async () => {
    const load = vi.fn().mockResolvedValue(false);
    expect(await verifyImageUrl(URL, { load, sleep: noWait, attempts: 3 })).toBe(false);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("cada nova tentativa muda a URL (um 404 antigo em cache não atrapalha) e a primeira vai limpa", async () => {
    const seen: string[] = [];
    const load = vi.fn(async (url: string) => {
      seen.push(url);
      return false;
    });
    await verifyImageUrl(URL, { load, sleep: noWait, attempts: 3 });
    expect(seen).toEqual([URL, `${URL}?v=1`, `${URL}?v=2`]);
  });

  it("withAttempt respeita parâmetros que já existem", () => {
    expect(withAttempt(`${URL}?x=1`, 2)).toBe(`${URL}?x=1&v=2`);
    expect(withAttempt(URL, 0)).toBe(URL);
  });
});

describe("fitWithin (tamanho padronizado de logo e avatar)", () => {
  it("reduz mantendo a proporção e nunca amplia", () => {
    expect(fitWithin(2000, 1000, 512)).toEqual({ width: 512, height: 256, scale: 0.256 });
    expect(fitWithin(300, 300, 512)).toEqual({ width: 300, height: 300, scale: 1 });
  });
  it("logo e foto de perfil têm limites menores que a foto de produto", () => {
    expect(MAX_SIDE_BY_FOLDER.avatar).toBeLessThan(MAX_SIDE_BY_FOLDER.logo);
    expect(MAX_SIDE_BY_FOLDER.logo).toBeLessThan(MAX_SIDE_BY_FOLDER.products);
  });
  it("dimensão zero não quebra", () => {
    expect(fitWithin(0, 0, 512).width).toBe(1);
  });
});
