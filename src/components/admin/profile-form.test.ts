// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  saveMyProfile: vi.fn(),
  saveMyAvatar: vi.fn(),
  changeMyPassword: vi.fn(),
  changeMyEmail: vi.fn(),
  upload: vi.fn(),
  toast: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/actions/profile-admin", () => ({
  saveMyProfile: mocks.saveMyProfile,
  saveMyAvatar: mocks.saveMyAvatar,
  changeMyPassword: mocks.changeMyPassword,
  changeMyEmail: mocks.changeMyEmail,
}));
vi.mock("@/lib/upload-image", () => ({ uploadImage: mocks.upload }));
vi.mock("./admin-toaster", () => ({ showAdminToast: mocks.toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

import { ProfileForm, type ProfileFormData } from "./profile-form";

const profile: ProfileFormData = { name: "Karina Gabriele", email: "karina@loja.com", phone: "44999998888", avatarUrl: null, role: "OWNER", storeName: "Passaporte Burguer" };
const renderForm = (over: Partial<ProfileFormData> = {}) => render(createElement(ProfileForm, { profile: { ...profile, ...over } }));

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

beforeEach(() => {
  Object.values(mocks).forEach((fn) => fn.mockReset());
});
afterEach(() => cleanup());

describe("dados pessoais", () => {
  it("mostra nome, telefone com máscara, cargo e loja (somente leitura)", () => {
    renderForm();
    expect(field("Nome completo").value).toBe("Karina Gabriele");
    expect(field("Telefone / WhatsApp").value).toBe("(44) 99999-8888");
    expect(screen.getByTestId("role-badge").textContent).toBe("Proprietário");
    expect(screen.getByText("Passaporte Burguer")).toBeTruthy();
  });

  it("cargo de operador", () => {
    renderForm({ role: "KITCHEN" });
    expect(screen.getByTestId("role-badge").textContent).toBe("Operador");
  });

  it("a máscara do telefone acompanha a digitação", async () => {
    const user = userEvent.setup();
    renderForm({ phone: null });
    await user.type(field("Telefone / WhatsApp"), "44988887777");
    expect(field("Telefone / WhatsApp").value).toBe("(44) 98888-7777");
  });

  it("salvar envia só nome e telefone (nunca id ou cargo), mostra o aviso e atualiza a tela", async () => {
    mocks.saveMyProfile.mockResolvedValue({ ok: true, data: null });
    const user = userEvent.setup();
    renderForm();
    await user.clear(field("Nome completo"));
    await user.type(field("Nome completo"), "Karina G. Silva");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(mocks.saveMyProfile).toHaveBeenCalledTimes(1));
    expect(mocks.saveMyProfile).toHaveBeenCalledWith({ name: "Karina G. Silva", phone: "(44) 99999-8888" });
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.toast).toHaveBeenCalledWith("Perfil salvo.");
  });

  it("erro de validação aparece no campo e NÃO apaga o que foi digitado", async () => {
    mocks.saveMyProfile.mockResolvedValue({ ok: false, error: "Dados inválidos.", fieldErrors: { phone: ["Telefone inválido. Informe o DDD e o número."] } });
    const user = userEvent.setup();
    renderForm();
    await user.clear(field("Telefone / WhatsApp"));
    await user.type(field("Telefone / WhatsApp"), "123");
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("Telefone inválido. Informe o DDD e o número.")).toBeTruthy();
    expect(field("Telefone / WhatsApp").value).toBe("(12) 3");
    expect(field("Nome completo").value).toBe("Karina Gabriele");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

describe("foto de perfil", () => {
  it("sem foto mostra a inicial e esconde Remover foto", () => {
    renderForm();
    expect(screen.getByTestId("profile-initial").textContent).toBe("K");
    expect(screen.queryByRole("button", { name: /Remover foto/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Alterar foto/ })).toBeTruthy();
  });

  it("escolher um arquivo envia, grava e mostra a foto nova", async () => {
    mocks.upload.mockResolvedValue("https://cdn.usebrasko.com.br/t1/avatar/u-1.webp");
    mocks.saveMyAvatar.mockResolvedValue({ ok: true, data: null });
    const { container } = renderForm();
    const file = new File(["x"], "eu.png", { type: "image/png" });
    fireEvent.change(screen.getByTestId("avatar-input"), { target: { files: [file] } });

    await waitFor(() => expect(mocks.saveMyAvatar).toHaveBeenCalledWith({ url: "https://cdn.usebrasko.com.br/t1/avatar/u-1.webp" }));
    expect(mocks.upload).toHaveBeenCalledWith(file, "avatar");
    await waitFor(() => expect(container.querySelector("img")?.getAttribute("src")).toBe("https://cdn.usebrasko.com.br/t1/avatar/u-1.webp"));
    expect(screen.getByRole("button", { name: /Remover foto/ })).toBeTruthy();
  });

  it("falha no envio mostra o erro e não grava nada", async () => {
    mocks.upload.mockRejectedValue(new Error("A foto de perfil deve ter no máximo 2MB."));
    renderForm();
    fireEvent.change(screen.getByTestId("avatar-input"), { target: { files: [new File(["x"], "g.png", { type: "image/png" })] } });
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith("A foto de perfil deve ter no máximo 2MB.", "error"));
    expect(mocks.saveMyAvatar).not.toHaveBeenCalled();
  });

  it("Remover foto grava nulo e volta para a inicial", async () => {
    mocks.saveMyAvatar.mockResolvedValue({ ok: true, data: null });
    const { container } = renderForm({ avatarUrl: "https://cdn.usebrasko.com.br/t1/avatar/u-1.webp" });
    await userEvent.setup().click(screen.getByRole("button", { name: /Remover foto/ }));
    await waitFor(() => expect(mocks.saveMyAvatar).toHaveBeenCalledWith({ url: null }));
    await waitFor(() => expect(container.querySelector("img")).toBeNull());
    expect(screen.getByTestId("profile-initial")).toBeTruthy();
  });
});

describe("troca de senha", () => {
  async function fillPasswords(user: ReturnType<typeof userEvent.setup>, current = "senha-atual-1", next = "nova-senha-9", confirm = "nova-senha-9") {
    const inputs = document.querySelectorAll<HTMLInputElement>("#current-password, #new-password, #confirm-password");
    await user.type(inputs[0], current);
    await user.type(inputs[1], next);
    await user.type(inputs[2], confirm);
  }
  const values = () => ["#current-password", "#new-password", "#confirm-password"].map((s) => (document.querySelector(s) as HTMLInputElement).value);

  it("sucesso envia os três campos e limpa o formulário", async () => {
    mocks.changeMyPassword.mockResolvedValue({ ok: true, data: null });
    const user = userEvent.setup();
    renderForm();
    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Alterar senha" }));
    await waitFor(() => expect(mocks.changeMyPassword).toHaveBeenCalledWith({ currentPassword: "senha-atual-1", newPassword: "nova-senha-9", confirmPassword: "nova-senha-9" }));
    await waitFor(() => expect(values()).toEqual(["", "", ""]));
  });

  it("erro (senha atual incorreta) mostra a mensagem no campo e PRESERVA tudo o que foi digitado", async () => {
    mocks.changeMyPassword.mockResolvedValue({ ok: false, error: "A senha atual está incorreta.", fieldErrors: { currentPassword: ["A senha atual está incorreta."] } });
    const user = userEvent.setup();
    renderForm();
    await fillPasswords(user, "errada-123");
    await user.click(screen.getByRole("button", { name: "Alterar senha" }));
    expect(await screen.findByText("A senha atual está incorreta.")).toBeTruthy();
    expect(values()).toEqual(["errada-123", "nova-senha-9", "nova-senha-9"]);
  });

  it("confirmação divergente (erro de campo) também preserva os valores", async () => {
    mocks.changeMyPassword.mockResolvedValue({ ok: false, error: "Dados inválidos.", fieldErrors: { confirmPassword: ["A confirmação não é igual à nova senha."] } });
    const user = userEvent.setup();
    renderForm();
    await fillPasswords(user, "senha-atual-1", "nova-senha-9", "outra-coisa-9");
    await user.click(screen.getByRole("button", { name: "Alterar senha" }));
    expect(await screen.findByText("A confirmação não é igual à nova senha.")).toBeTruthy();
    expect(values()).toEqual(["senha-atual-1", "nova-senha-9", "outra-coisa-9"]);
  });

  it("cada campo tem o olho para mostrar e ocultar", async () => {
    const user = userEvent.setup();
    renderForm();
    const field = document.querySelector("#new-password") as HTMLInputElement;
    expect(field.type).toBe("password");
    await user.click(screen.getByRole("button", { name: "Mostrar ou ocultar nova senha" }));
    expect(field.type).toBe("text");
    await user.click(screen.getByRole("button", { name: "Mostrar ou ocultar nova senha" }));
    expect(field.type).toBe("password");
  });
});

describe("e-mail de acesso", () => {
  it("mostra o e-mail atual e só abre a edição ao pedir", async () => {
    const user = userEvent.setup();
    renderForm();
    expect(screen.getByTestId("current-email").textContent).toBe("karina@loja.com");
    expect(screen.queryByLabelText("Novo e-mail")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Alterar e-mail" }));
    expect(screen.getByLabelText("Novo e-mail")).toBeTruthy();
  });

  it("exige a senha atual: envia novo e-mail + senha e atualiza o e-mail exibido", async () => {
    mocks.changeMyEmail.mockResolvedValue({ ok: true, data: null });
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole("button", { name: "Alterar e-mail" }));
    await user.type(screen.getByLabelText("Novo e-mail"), "Nova@Loja.com");
    await user.type(document.querySelector("#email-password") as HTMLInputElement, "senha-atual-1");
    await user.click(screen.getByRole("button", { name: "Salvar e-mail" }));
    await waitFor(() => expect(mocks.changeMyEmail).toHaveBeenCalledWith({ newEmail: "Nova@Loja.com", currentPassword: "senha-atual-1" }));
    await waitFor(() => expect(screen.getByTestId("current-email").textContent).toBe("nova@loja.com"));
  });

  it("e-mail já usado mostra o erro no campo e mantém o que foi digitado", async () => {
    mocks.changeMyEmail.mockResolvedValue({ ok: false, error: "Este e-mail já está em uso por outro usuário.", fieldErrors: { newEmail: ["Este e-mail já está em uso por outro usuário."] } });
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole("button", { name: "Alterar e-mail" }));
    await user.type(screen.getByLabelText("Novo e-mail"), "outro@loja.com");
    await user.type(document.querySelector("#email-password") as HTMLInputElement, "senha-atual-1");
    await user.click(screen.getByRole("button", { name: "Salvar e-mail" }));
    expect(await screen.findByText("Este e-mail já está em uso por outro usuário.")).toBeTruthy();
    expect((screen.getByLabelText("Novo e-mail") as HTMLInputElement).value).toBe("outro@loja.com");
    expect(screen.getByTestId("current-email").textContent).toBe("karina@loja.com");
  });
});
