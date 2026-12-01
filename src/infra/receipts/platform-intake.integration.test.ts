/**
 * Número da plataforma com SQL real (PGlite): o dono cadastrado lança notinha na PRÓPRIA loja; qualquer outro número
 * recebe o aviso (uma vez por hora) e nada é lançado.
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { storeSettings } from "@/infra/db/schema";
import { getTestDb, resetTestDb } from "@/test/pg-harness";
import { seedTenant } from "@/test/seed";

vi.mock("@/infra/db", async () => (await import("@/test/pg-db-module")).makeModule());

const sendText = vi.fn(async () => undefined);
vi.mock("@/infra/whatsapp/client", () => ({
  sendTextMessage: (...args: unknown[]) => sendText(...(args as [])),
  platformCredentials: () => ({ phoneNumberId: "PLAT", accessToken: "tok" }),
  downloadMedia: vi.fn(),
  sendCtaUrlButton: vi.fn(),
}));

const receipt = vi.fn(async () => ({ status: "CREATED" }));
const text = vi.fn(async () => ({ status: "CREATED" }));
vi.mock("./whatsapp-intake", () => ({
  defaultIntakeDeps: () => ({ adminBaseUrl: "https://app.example" }),
  secureBaseUrl: (u: string) => u,
  processOwnerReceipt: (...args: unknown[]) => receipt(...(args as [])),
  processOwnerText: (...args: unknown[]) => text(...(args as [])),
}));

import { findOwnerTenantIds, handlePlatformMessages, ownerPhoneTakenByOtherTenant } from "./platform-intake";

let tenantA: string;
let tenantB: string;

async function setOwner(tenantId: string, phone: string) {
  const { db } = await getTestDb();
  await db.insert(storeSettings).values({ tenantId, openingHours: {} as never, ownerPhone: phone }).onConflictDoUpdate({ target: storeSettings.tenantId, set: { ownerPhone: phone } });
}

const msg = (phone: string, over: Record<string, unknown> = {}) =>
  ({ wamid: "w" + Math.random(), phone, mediaType: "text", content: "queijo 2kg R$ 40", phoneNumberId: "PLAT", ...over }) as never;

beforeEach(async () => {
  vi.clearAllMocks();
  await resetTestDb();
  const { db } = await getTestDb();
  tenantA = await seedTenant(db);
  tenantB = await seedTenant(db);
  await setOwner(tenantA, "44999990001");
  await setOwner(tenantB, "11988887777");
});

describe("findOwnerTenantIds", () => {
  it("acha a loja do dono tolerando DDI e 9º dígito", async () => {
    expect(await findOwnerTenantIds("5544999990001")).toEqual([tenantA]);
    expect(await findOwnerTenantIds("554499990001")).toEqual([tenantA]);
    expect(await findOwnerTenantIds("5511988887777")).toEqual([tenantB]);
    expect(await findOwnerTenantIds("5599900000000")).toEqual([]);
  });

  it("ownerPhoneTakenByOtherTenant barra o telefone de outro dono", async () => {
    expect(await ownerPhoneTakenByOtherTenant("44999990001", tenantB)).toBe(true);
    expect(await ownerPhoneTakenByOtherTenant("44999990001", tenantA)).toBe(false);
    expect(await ownerPhoneTakenByOtherTenant("44900000000", tenantA)).toBe(false);
  });
});

describe("handlePlatformMessages", () => {
  it("foto do dono vai para a notinha da loja DELE", async () => {
    await handlePlatformMessages([msg("5511988887777", { mediaType: "image", mediaId: "m1" })]);
    expect(receipt).toHaveBeenCalledTimes(1);
    expect((receipt.mock.calls[0] as unknown[])[0]).toBe(tenantB);
    expect(sendText).not.toHaveBeenCalled();
  });

  it("texto do dono vira compra por texto na loja dele", async () => {
    await handlePlatformMessages([msg("5544999990001")]);
    expect(text).toHaveBeenCalledTimes(1);
    expect((text.mock.calls[0] as unknown[])[0]).toBe(tenantA);
  });

  it("número desconhecido recebe o aviso e nada é lançado", async () => {
    await handlePlatformMessages([msg("5544911112222"), msg("5544911112222", { mediaType: "image", mediaId: "m" })]);
    expect(receipt).not.toHaveBeenCalled();
    expect(text).not.toHaveBeenCalled();
    expect(sendText).toHaveBeenCalledTimes(1); // um aviso só, mesmo com 2 mensagens
    expect((sendText.mock.calls[0] as unknown[])[1]).toMatch(/não recebe pedidos/);
  });

  it("o aviso não se repete dentro de 1 hora para o mesmo número", async () => {
    await handlePlatformMessages([msg("5544911112222")]);
    await handlePlatformMessages([msg("5544911112222")]);
    expect(sendText).toHaveBeenCalledTimes(1);
  });

  it("dono com áudio: ignorado, sem aviso", async () => {
    await handlePlatformMessages([msg("5544999990001", { mediaType: "audio", mediaId: "a" })]);
    expect(receipt).not.toHaveBeenCalled();
    expect(text).not.toHaveBeenCalled();
    expect(sendText).not.toHaveBeenCalled();
  });

  it("telefone em duas lojas: avisa o dono para falar com o suporte", async () => {
    const { db } = await getTestDb();
    await db.update(storeSettings).set({ ownerPhone: "44999990001" }).where(eq(storeSettings.tenantId, tenantB));
    await handlePlatformMessages([msg("5544999990001")]);
    expect(text).not.toHaveBeenCalled();
    expect((sendText.mock.calls[0] as unknown[])[1]).toMatch(/mais de uma loja/);
  });
});
