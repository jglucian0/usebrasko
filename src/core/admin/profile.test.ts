import { describe, expect, it } from "vitest";

import {
  avatarKey,
  avatarOwnedBy,
  emailChangeSchema,
  formatPhoneBr,
  normalizePhone,
  ownedAvatarKey,
  passwordChangeSchema,
  profileSchema,
  roleLabel,
} from "./profile";

const TENANT = "11111111-1111-4111-8111-111111111111";
const ME = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const url = (key: string) => `https://cdn.usebrasko.com.br/${key}`;

describe("cargo", () => {
  it("rótulos em português", () => {
    expect(roleLabel("OWNER")).toBe("Proprietário");
    expect(roleLabel("KITCHEN")).toBe("Operador");
  });
});

describe("telefone", () => {
  it("normaliza para só dígitos, aceitando +55 e máscara", () => {
    expect(normalizePhone("(44) 99999-8888")).toBe("44999998888");
    expect(normalizePhone("+55 44 99999-8888")).toBe("44999998888");
    expect(normalizePhone("44 3333-4444")).toBe("4433334444");
  });
  it("recusa número incompleto, sem DDD ou celular sem o 9", () => {
    expect(normalizePhone("99999-8888")).toBeNull();
    expect(normalizePhone("(44) 8888-77")).toBeNull();
    expect(normalizePhone("44 88888-7777")).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });
  it("máscara de digitação, também com número parcial", () => {
    expect(formatPhoneBr("44999998888")).toBe("(44) 99999-8888");
    expect(formatPhoneBr("4433334444")).toBe("(44) 3333-4444");
    expect(formatPhoneBr("449")).toBe("(44) 9");
    expect(formatPhoneBr("4")).toBe("(4");
    expect(formatPhoneBr("")).toBe("");
  });
});

describe("profileSchema", () => {
  it("nome obrigatório e telefone opcional", () => {
    expect(profileSchema.parse({ name: "  Karina Gabriele " })).toEqual({ name: "Karina Gabriele", phone: null });
    expect(profileSchema.parse({ name: "Karina", phone: "(44) 99999-8888" }).phone).toBe("44999998888");
    expect(profileSchema.parse({ name: "Karina", phone: "" }).phone).toBeNull();
  });
  it("recusa nome curto e telefone inválido, com mensagens em português", () => {
    const short = profileSchema.safeParse({ name: "K" });
    expect(short.success).toBe(false);
    const phone = profileSchema.safeParse({ name: "Karina", phone: "123" });
    expect(phone.success).toBe(false);
    if (!phone.success) expect(phone.error.issues[0].message).toContain("Telefone inválido");
  });
  it("ignora qualquer userId/role que venha no corpo (nunca é lido)", () => {
    const parsed = profileSchema.parse({ name: "Karina", userId: OTHER, role: "OWNER" });
    expect(parsed).toEqual({ name: "Karina", phone: null });
  });
});

describe("passwordChangeSchema", () => {
  const ok = { currentPassword: "antiga-123", newPassword: "nova-senha-1", confirmPassword: "nova-senha-1" };
  it("aceita uma troca válida", () => {
    expect(passwordChangeSchema.safeParse(ok).success).toBe(true);
  });
  it("recusa confirmação divergente", () => {
    const r = passwordChangeSchema.safeParse({ ...ok, confirmPassword: "outra-coisa-1" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.flatten().fieldErrors.confirmPassword?.[0]).toContain("não é igual");
  });
  it("recusa senha nova curta e igual à atual", () => {
    expect(passwordChangeSchema.safeParse({ ...ok, newPassword: "curta", confirmPassword: "curta" }).success).toBe(false);
    const same = passwordChangeSchema.safeParse({ currentPassword: "mesma-senha-1", newPassword: "mesma-senha-1", confirmPassword: "mesma-senha-1" });
    expect(same.success).toBe(false);
  });
  it("exige a senha atual", () => {
    expect(passwordChangeSchema.safeParse({ ...ok, currentPassword: "" }).success).toBe(false);
  });
});

describe("emailChangeSchema", () => {
  it("normaliza o e-mail e exige a senha atual", () => {
    expect(emailChangeSchema.parse({ newEmail: " Novo@Loja.com ", currentPassword: "x" }).newEmail).toBe("novo@loja.com");
    expect(emailChangeSchema.safeParse({ newEmail: "invalido", currentPassword: "x" }).success).toBe(false);
    expect(emailChangeSchema.safeParse({ newEmail: "a@b.com", currentPassword: "" }).success).toBe(false);
  });
});

describe("foto de perfil: de quem é", () => {
  const mine = url(avatarKey(TENANT, ME, "webp", 1700000000000));
  it("a chave leva a loja e o usuário", () => {
    expect(avatarKey(TENANT, ME, "webp", 5)).toBe(`${TENANT}/avatar/${ME}-5.webp`);
  });
  it("reconhece a foto do próprio usuário", () => {
    expect(avatarOwnedBy(mine, TENANT, ME)).toBe(true);
    expect(ownedAvatarKey(mine, TENANT, ME)).toBe(`${TENANT}/avatar/${ME}-1700000000000.webp`);
  });
  it("recusa foto de outro usuário, de outra loja, antiga (sem usuário) ou truque de caminho", () => {
    expect(avatarOwnedBy(url(avatarKey(TENANT, OTHER, "webp", 1)), TENANT, ME)).toBe(false);
    expect(avatarOwnedBy(url(avatarKey(OTHER, ME, "webp", 1)), TENANT, ME)).toBe(false);
    expect(avatarOwnedBy(url(`${TENANT}/avatar/aaaa-bbbb.webp`), TENANT, ME)).toBe(false);
    expect(avatarOwnedBy(url(`${TENANT}/avatar/${ME}-1/../../${OTHER}-1.webp`), TENANT, ME)).toBe(false);
    expect(ownedAvatarKey(url(avatarKey(TENANT, OTHER, "webp", 1)), TENANT, ME)).toBeNull();
    expect(avatarOwnedBy(null, TENANT, ME)).toBe(false);
    expect(avatarOwnedBy("não é url", TENANT, ME)).toBe(false);
  });
});
