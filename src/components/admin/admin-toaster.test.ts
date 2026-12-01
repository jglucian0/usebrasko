// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GENERIC_SAVED } from "@/core/admin/toast-queue";

import { AdminToaster, showAdminToast } from "./admin-toaster";
import { Toast } from "./toast";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const messages = () => screen.queryAllByRole("status").map((el) => el.textContent);

describe("avisos do painel não se sobrepõem", () => {
  it("o aviso da tela e o genérico da ação (o caso da imagem) viram UM só aviso", () => {
    render(createElement(AdminToaster));
    act(() => {
      showAdminToast("Configurações salvas com sucesso.");
      showAdminToast(GENERIC_SAVED);
    });
    expect(messages()).toEqual(["Configurações salvas com sucesso."]);
  });

  it("a ordem inversa (genérico primeiro) também termina com um só aviso, o específico", () => {
    render(createElement(AdminToaster));
    act(() => {
      showAdminToast(GENERIC_SAVED);
      showAdminToast("Configurações salvas com sucesso.");
    });
    expect(messages()).toEqual(["Configurações salvas com sucesso."]);
  });

  it("avisos realmente diferentes ficam EMPILHADOS no mesmo contêiner, não um sobre o outro", () => {
    render(createElement(AdminToaster));
    act(() => {
      showAdminToast("Cardápio salvo.");
      showAdminToast("Não foi possível enviar a imagem.", "error");
    });
    expect(messages()).toEqual(["Cardápio salvo.", "Não foi possível enviar a imagem."]);
    const stack = screen.getByTestId("toast-stack");
    expect(stack.className).toContain("flex-col");
    expect(stack.children).toHaveLength(2);
    // Cada aviso é um item do fluxo (sem posição fixa própria): quem é fixo é só o contêiner.
    for (const child of Array.from(stack.children)) expect(child.className).not.toContain("fixed");
  });

  it("cada aviso some sozinho depois de alguns segundos", () => {
    vi.useFakeTimers();
    render(createElement(AdminToaster));
    act(() => showAdminToast("Salvo."));
    expect(messages()).toEqual(["Salvo."]);
    act(() => {
      vi.advanceTimersByTime(4100);
    });
    expect(messages()).toEqual([]);
  });
});

describe("o aviso local da tela vai para a fila global", () => {
  it("com o painel montado, o Toast da tela aparece UMA vez na fila e limpa o estado local", () => {
    const onDismiss = vi.fn();
    render(createElement("div", null, createElement(AdminToaster), createElement(Toast, { toast: { kind: "success", message: "Configurações salvas com sucesso." }, onDismiss })));
    expect(messages()).toEqual(["Configurações salvas com sucesso."]);
    expect(onDismiss).toHaveBeenCalled();
  });

  it("o aviso da tela somado ao genérico da ação continua sendo um só", () => {
    render(createElement("div", null, createElement(AdminToaster), createElement(Toast, { toast: { kind: "success", message: "Configurações salvas com sucesso." }, onDismiss: () => undefined })));
    act(() => showAdminToast(GENERIC_SAVED));
    expect(messages()).toEqual(["Configurações salvas com sucesso."]);
  });

  it("sem a fila global (tela fora do shell) o Toast se desenha sozinho, como antes", () => {
    render(createElement(Toast, { toast: { kind: "error", message: "Falhou." }, onDismiss: () => undefined }));
    expect(messages()).toEqual(["Falhou."]);
  });
});
