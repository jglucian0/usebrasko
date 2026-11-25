import { describe, expect, it } from "vitest";

import { decryptSecret, encryptSecret, parseEncryptionKey } from "./secret-box";

const KEY = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i + 1)));

describe("secret-box (AES-GCM)", () => {
  it("cifra e decifra de volta", async () => {
    const sealed = await encryptSecret(KEY, JSON.stringify({ token: "abc123" }));
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("abc123");
    expect(await decryptSecret(KEY, sealed)).toBe(JSON.stringify({ token: "abc123" }));
  });

  it("cada cifragem usa um IV novo (mesmo texto, saídas diferentes)", async () => {
    expect(await encryptSecret(KEY, "x")).not.toBe(await encryptSecret(KEY, "x"));
  });

  it("detecta adulteração do conteúdo", async () => {
    const sealed = await encryptSecret(KEY, "segredo");
    const parts = sealed.split(".");
    const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -4)}AAAA`;
    await expect(decryptSecret(KEY, tampered)).rejects.toThrow();
  });

  it("chave errada não decifra", async () => {
    const other = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
    await expect(decryptSecret(other, await encryptSecret(KEY, "segredo"))).rejects.toThrow();
  });

  it("recusa formato desconhecido", async () => {
    await expect(decryptSecret(KEY, "lixo")).rejects.toThrow();
  });

  it("chave precisa ter 32 bytes em base64", () => {
    expect(() => parseEncryptionKey(undefined)).toThrow(/FISCAL_ENCRYPTION_KEY/);
    expect(() => parseEncryptionKey(btoa("curta"))).toThrow(/32 bytes/);
    expect(parseEncryptionKey(KEY)).toHaveLength(32);
  });
});
