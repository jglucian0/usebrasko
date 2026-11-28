import { describe, expect, it } from "vitest";

import { assistantInputSchema, DEFAULT_ASSISTANT_AVATAR, DEFAULT_ASSISTANT_NAME, resolveAssistant } from "./assistant";

describe("resolveAssistant", () => {
  it("sem configuração: Malu com o avatar padrão", () => {
    expect(resolveAssistant(null)).toEqual({ name: "Malu", avatarUrl: DEFAULT_ASSISTANT_AVATAR });
    expect(resolveAssistant(undefined).name).toBe(DEFAULT_ASSISTANT_NAME);
    expect(resolveAssistant("lixo").name).toBe("Malu");
  });

  it("nome customizado do tenant (ex.: Bia)", () => {
    expect(resolveAssistant({ name: "  Bia " }).name).toBe("Bia");
  });

  it("nome vazio ou curto demais volta para Malu", () => {
    expect(resolveAssistant({ name: "   " }).name).toBe("Malu");
    expect(resolveAssistant({ name: "B" }).name).toBe("Malu");
    expect(resolveAssistant({ name: 42 }).name).toBe("Malu");
  });

  it("limita o tamanho do nome", () => {
    expect(resolveAssistant({ name: "a".repeat(80) }).name).toHaveLength(30);
  });

  it("avatar: aceita caminho local e https, rejeita o resto", () => {
    expect(resolveAssistant({ avatarUrl: "/img/bia.png" }).avatarUrl).toBe("/img/bia.png");
    expect(resolveAssistant({ avatarUrl: "https://cdn.exemplo.com/bia.png" }).avatarUrl).toBe("https://cdn.exemplo.com/bia.png");
    expect(resolveAssistant({ avatarUrl: "javascript:alert(1)" }).avatarUrl).toBe(DEFAULT_ASSISTANT_AVATAR);
    expect(resolveAssistant({ avatarUrl: "//evil.com/x.png" }).avatarUrl).toBe(DEFAULT_ASSISTANT_AVATAR);
    expect(resolveAssistant({ avatarUrl: "http://inseguro.com/x.png" }).avatarUrl).toBe(DEFAULT_ASSISTANT_AVATAR);
  });
});

describe("assistantInputSchema", () => {
  it("apara espaços e valida o tamanho", () => {
    expect(assistantInputSchema.parse({ name: " Bia " }).name).toBe("Bia");
    expect(assistantInputSchema.safeParse({ name: "B" }).success).toBe(false);
    expect(assistantInputSchema.safeParse({ name: "a".repeat(31) }).success).toBe(false);
  });
});
