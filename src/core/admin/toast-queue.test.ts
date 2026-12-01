import { describe, expect, it } from "vitest";

import { dismissToast, enqueueToast, GENERIC_SAVED, MAX_VISIBLE, type ToastItem } from "./toast-queue";

const ok = (message: string) => ({ kind: "success" as const, message });
const err = (message: string) => ({ kind: "error" as const, message });

describe("fila de avisos", () => {
  it("empilha avisos diferentes, nunca um sobre o outro", () => {
    let q: ToastItem[] = [];
    q = enqueueToast(q, ok("Configurações salvas com sucesso."), 0, 1);
    q = enqueueToast(q, err("Falhou."), 100, 2);
    expect(q.map((t) => t.message)).toEqual(["Configurações salvas com sucesso.", "Falhou."]);
  });

  it("o aviso genérico não aparece se um específico acabou de chegar da mesma ação", () => {
    let q = enqueueToast([], ok("Configurações salvas com sucesso."), 0, 1);
    q = enqueueToast(q, ok(GENERIC_SAVED), 300, 2);
    expect(q.map((t) => t.message)).toEqual(["Configurações salvas com sucesso."]);
  });

  it("o aviso específico que chega DEPOIS substitui o genérico recém-mostrado", () => {
    let q = enqueueToast([], ok(GENERIC_SAVED), 0, 1);
    q = enqueueToast(q, ok("Configurações salvas com sucesso."), 300, 2);
    expect(q.map((t) => t.message)).toEqual(["Configurações salvas com sucesso."]);
  });

  it("o genérico sozinho aparece normalmente, e de novo bem depois", () => {
    let q = enqueueToast([], ok(GENERIC_SAVED), 0, 1);
    expect(q).toHaveLength(1);
    q = dismissToast(q, 1);
    q = enqueueToast(q, ok(GENERIC_SAVED), 10_000, 2);
    expect(q.map((t) => t.message)).toEqual([GENERIC_SAVED]);
  });

  it("um erro nunca é engolido pelo genérico", () => {
    let q = enqueueToast([], err("Não foi possível salvar."), 0, 1);
    q = enqueueToast(q, ok(GENERIC_SAVED), 200, 2);
    expect(q.map((t) => t.message)).toEqual(["Não foi possível salvar.", GENERIC_SAVED]);
  });

  it("o mesmo texto repetido renova o aviso em vez de empilhar cópias", () => {
    let q = enqueueToast([], ok("Salvo."), 0, 1);
    q = enqueueToast(q, ok("Salvo."), 2000, 2);
    expect(q).toHaveLength(1);
    expect(q[0].id).toBe(2);
  });

  it("mostra no máximo os últimos avisos", () => {
    let q: ToastItem[] = [];
    for (let i = 0; i < 6; i++) q = enqueueToast(q, ok(`Aviso ${i}`), i * 10, i + 1);
    expect(q).toHaveLength(MAX_VISIBLE);
    expect(q.map((t) => t.message)).toEqual(["Aviso 3", "Aviso 4", "Aviso 5"]);
  });

  it("dismissToast remove só o aviso pedido", () => {
    let q = enqueueToast([], ok("A"), 0, 1);
    q = enqueueToast(q, ok("B"), 10, 2);
    expect(dismissToast(q, 1).map((t) => t.message)).toEqual(["B"]);
  });
});
