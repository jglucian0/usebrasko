// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const login = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/actions/auth", () => ({ loginAdmin: login.fn }));

import { INVALID_CREDENTIALS_TEXT, NETWORK_ERROR_TEXT } from "@/core/auth/login-feedback";

import { LoginForm } from "./login-form";

const renderForm = (props: { brandName?: string | null; storeName?: string | null } = {}) =>
  render(createElement(LoginForm, { brandName: props.brandName ?? null, storeName: props.storeName ?? null }));

const email = () => screen.getByLabelText("E-mail") as HTMLInputElement;
const password = () => screen.getByLabelText("Senha") as HTMLInputElement;
const submit = () => screen.getByRole("button", { name: /entrar|entrando/i }) as HTMLButtonElement;

async function fill(user: ReturnType<typeof userEvent.setup>, mail = "ana@loja.com.br", pass = "senha-errada") {
  await user.type(email(), mail);
  await user.type(password(), pass);
}

beforeEach(() => {
  login.fn.mockReset();
  // O jsdom não navega: troca o location por um espião, usado no caso de sucesso.
  Object.defineProperty(window, "location", { configurable: true, value: { assign: vi.fn() } });
});
afterEach(() => cleanup());

describe("erro de credencial NÃO apaga o que foi digitado", () => {
  it("mantém e-mail e senha, mostra a mensagem clara e leva o foco para a senha", async () => {
    login.fn.mockResolvedValue({ ok: false, error: "E-mail ou senha inválidos." });
    const user = userEvent.setup();
    renderForm();
    await fill(user);
    await user.click(submit());

    expect((await screen.findByRole("alert")).textContent).toContain(INVALID_CREDENTIALS_TEXT);
    expect(email().value).toBe("ana@loja.com.br");
    expect(password().value).toBe("senha-errada");
    await waitFor(() => expect(document.activeElement).toBe(password()));
    // O texto da senha fica selecionado: basta digitar a certa por cima.
    expect(password().selectionStart).toBe(0);
    expect(password().selectionEnd).toBe("senha-errada".length);
  });

  it("um segundo erro seguido também devolve o foco à senha", async () => {
    login.fn.mockResolvedValue({ ok: false, error: "E-mail ou senha inválidos." });
    const user = userEvent.setup();
    renderForm();
    await fill(user);
    await user.click(submit());
    await screen.findByRole("alert");
    await user.click(email()); // o usuário mexeu em outro campo
    await user.click(submit());
    await waitFor(() => expect(document.activeElement).toBe(password()));
    expect(email().value).toBe("ana@loja.com.br");
  });

  it("falha de rede também preserva os campos e mostra o aviso de conexão", async () => {
    login.fn.mockRejectedValue(new Error("fetch failed"));
    const user = userEvent.setup();
    renderForm();
    await fill(user);
    await user.click(submit());
    expect((await screen.findByRole("alert")).textContent).toContain(NETWORK_ERROR_TEXT);
    expect(email().value).toBe("ana@loja.com.br");
    expect(password().value).toBe("senha-errada");
  });

  it("bloqueio por muitas tentativas mostra o texto do servidor e mantém os campos", async () => {
    login.fn.mockResolvedValue({ ok: false, error: "Muitas tentativas. Tente novamente em 5 min." });
    const user = userEvent.setup();
    renderForm();
    await fill(user);
    await user.click(submit());
    expect((await screen.findByRole("alert")).textContent).toContain("Muitas tentativas. Tente novamente em 5 min.");
    expect(password().value).toBe("senha-errada");
  });

  it("e-mail em formato inválido (erro de campo) mostra o aviso no campo sem apagar nada", async () => {
    login.fn.mockResolvedValue({ ok: false, error: "Dados inválidos.", fieldErrors: { email: ["E-mail inválido."] } });
    const user = userEvent.setup();
    renderForm();
    await fill(user);
    await user.click(submit());
    expect(await screen.findByText("E-mail inválido.")).toBeTruthy();
    expect(email().value).toBe("ana@loja.com.br");
    expect(password().value).toBe("senha-errada");
  });
});

describe("envio", () => {
  it("durante o envio mostra Entrando..., trava o botão e faz UMA requisição mesmo com cliques repetidos", async () => {
    let finish!: (value: unknown) => void;
    login.fn.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    renderForm();
    await fill(user);
    await user.click(submit());

    await waitFor(() => expect(submit().textContent).toContain("Entrando..."));
    expect(submit().disabled).toBe(true);
    await user.click(submit());
    await user.click(submit());
    expect(login.fn).toHaveBeenCalledTimes(1);

    finish({ ok: false, error: "E-mail ou senha inválidos." });
    await waitFor(() => expect(submit().textContent).toBe("Entrar"));
    expect(submit().disabled).toBe(false);
  });

  it("login correto navega para o painel e mantém o botão travado até a página trocar", async () => {
    login.fn.mockResolvedValue({ redirectTo: "/admin" });
    const user = userEvent.setup();
    renderForm();
    await fill(user, "ana@loja.com.br", "senha-certa");
    await user.click(submit());
    await waitFor(() => expect(window.location.assign).toHaveBeenCalledWith("/admin"));
    expect(submit().disabled).toBe(true);
  });

  it("envia exatamente o e-mail e a senha digitados", async () => {
    login.fn.mockResolvedValue({ ok: false, error: "E-mail ou senha inválidos." });
    const user = userEvent.setup();
    renderForm();
    await fill(user, "dono@loja.com.br", "abc123");
    await user.click(submit());
    await screen.findByRole("alert");
    const data = login.fn.mock.calls[0][1] as FormData;
    expect(data.get("email")).toBe("dono@loja.com.br");
    expect(data.get("password")).toBe("abc123");
  });
});

describe("visibilidade da senha", () => {
  it("o botão só com ícone alterna entre senha oculta e visível", async () => {
    const user = userEvent.setup();
    renderForm();
    const toggle = screen.getByRole("button", { name: "Mostrar ou ocultar senha" });
    expect(password().type).toBe("password");
    expect(toggle.textContent).toBe(""); // só o ícone, sem texto
    await user.click(toggle);
    expect(password().type).toBe("text");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    await user.click(toggle);
    expect(password().type).toBe("password");
  });
});

describe("badge da loja e estrutura", () => {
  it("login por endereço de loja mostra Acessando: <loja> com a inicial", () => {
    renderForm({ storeName: "Passaporte Burguer" });
    const badge = screen.getByTestId("login-store-tag");
    expect(badge.textContent).toContain("Acessando: Passaporte Burguer");
    expect(badge.textContent?.startsWith("P")).toBe(true);
  });

  it("login unificado (app.) não mostra badge de loja", () => {
    renderForm({ storeName: null });
    expect(screen.queryByTestId("login-store-tag")).toBeNull();
  });

  it("cabeçalho enxuto, campos ergonômicos e link de recuperação na linha da senha", () => {
    renderForm();
    expect(screen.getByRole("heading", { name: "Acesse sua operação" })).toBeTruthy();
    expect(screen.getByText("Entre com o e-mail e senha da sua loja")).toBeTruthy();
    expect(screen.getByAltText("Brasko").getAttribute("src")).toContain("brasko-horizontal-principal");
    expect(screen.queryByText(/Painel Operacional/i)).toBeNull();
    expect(email().getAttribute("autocomplete")).toBe("email");
    expect(email().getAttribute("inputmode")).toBe("email");
    expect(email().placeholder).toBe("voce@sualoja.com.br");
    expect(password().placeholder).toBe("••••••••");
    expect(password().getAttribute("autocomplete")).toBe("current-password");
    const link = screen.getByRole("link", { name: "Esqueci minha senha?" });
    expect(link.getAttribute("href")).toBe("/admin/recuperar-senha");
    // Mesma linha do rótulo "Senha": o link e o rótulo dividem o mesmo contêiner.
    expect(link.parentElement).toBe(screen.getByText("Senha").parentElement);
    // 16px nos campos evita o zoom automático do iOS.
    expect(email().className).toContain("text-base");
    expect(password().className).toContain("text-base");
    expect(submit().className).toContain("h-11");
    expect(submit().className).toContain("w-full");
  });
});
