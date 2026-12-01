import { beforeEach, describe, expect, it, vi } from "vitest";

import { createPresignedUpload } from "./r2";

const TENANT = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  vi.stubEnv("R2_ACCOUNT_ID", "acct123");
  vi.stubEnv("R2_ACCESS_KEY_ID", "AKIAFAKE");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "secretfake");
  vi.stubEnv("R2_BUCKET_NAME", "brasko-media");
  vi.stubEnv("R2_PUBLIC_URL", "https://cdn.usebrasko.com.br");
});

describe("upload da foto de perfil", () => {
  it("a chave leva a loja e o usuário (vindo da sessão) e a URL pública aponta para o CDN", async () => {
    const upload = await createPresignedUpload({ tenantId: TENANT, userId: USER, contentType: "image/webp", sizeBytes: 50_000, folder: "avatar" });
    expect(upload.key).toMatch(new RegExp(`^${TENANT}/avatar/${USER}-\\d+\\.webp$`));
    expect(upload.publicUrl).toBe(`https://cdn.usebrasko.com.br/${upload.key}`);
    expect(upload.uploadUrl).toContain("/brasko-media/");
  });

  it("recusa foto sem usuário, acima de 2MB ou em formato fora de PNG/JPG/WebP", async () => {
    await expect(createPresignedUpload({ tenantId: TENANT, contentType: "image/webp", sizeBytes: 1000, folder: "avatar" })).rejects.toThrow(/usuário/);
    await expect(createPresignedUpload({ tenantId: TENANT, userId: USER, contentType: "image/webp", sizeBytes: 3 * 1024 * 1024, folder: "avatar" })).rejects.toThrow(/2MB/);
    await expect(createPresignedUpload({ tenantId: TENANT, userId: USER, contentType: "image/avif", sizeBytes: 1000, folder: "avatar" })).rejects.toThrow(/PNG, JPG ou WebP/);
  });

  it("logo e foto de produto seguem com o nome aleatório de sempre (limite de 5MB)", async () => {
    const logo = await createPresignedUpload({ tenantId: TENANT, userId: USER, contentType: "image/png", sizeBytes: 3 * 1024 * 1024, folder: "logo" });
    expect(logo.key).toMatch(new RegExp(`^${TENANT}/logo/[0-9a-f-]{36}\\.png$`));
    expect(logo.key).not.toContain(USER);
  });
});
