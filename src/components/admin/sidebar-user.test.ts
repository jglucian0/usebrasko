// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SidebarUser } from "./sidebar-user";

afterEach(() => cleanup());

type Props = Partial<Parameters<typeof SidebarUser>[0]>;
function renderUser(props: Props = {}) {
  const onNavigate = vi.fn();
  const onLogout = vi.fn();
  const utils = render(createElement(SidebarUser, { name: "Karina Gabriele", role: "OWNER", avatarUrl: null, active: false, onNavigate, onLogout, ...props }));
  return { ...utils, onNavigate, onLogout };
}

const link = () => screen.getByRole("link", { name: /Karina Gabriele/ }) as HTMLAnchorElement;
const logout = () => screen.getByRole("button", { name: "Sair da conta" }) as HTMLButtonElement;

describe("rodapé da sidebar: perfil", () => {
  it("o avatar, o nome e o cargo formam UM link para /admin/perfil, com tooltip Meu perfil", () => {
    renderUser();
    expect(link().getAttribute("href")).toBe("/admin/perfil");
    expect(link().getAttribute("title")).toBe("Meu perfil");
    expect(link().textContent).toContain("Karina Gabriele");
    expect(link().textContent).toContain("Proprietário");
    expect(link().className).toContain("hover:bg-[#1A1D22]");
    expect(link().className).toContain("min-w-0");
  });

  it("mostra o cargo do operador", () => {
    renderUser({ role: "KITCHEN" });
    expect(link().textContent).toContain("Operador");
  });

  it("em /admin/perfil o item fica destacado e marcado como página atual", () => {
    renderUser({ active: true });
    expect(link().getAttribute("aria-current")).toBe("page");
    expect(link().className).toContain("ring-1");
  });

  it("fora do perfil não fica destacado", () => {
    renderUser({ active: false });
    expect(link().getAttribute("aria-current")).toBeNull();
  });
});

describe("foto ou inicial", () => {
  it("sem foto mostra a inicial do nome em um círculo", () => {
    const { container } = renderUser();
    expect(screen.getByTestId("sidebar-user-initial").textContent).toBe("K");
    expect(screen.getByTestId("sidebar-user-initial").className).toContain("rounded-full");
    expect(container.querySelector("img")).toBeNull();
  });

  it("com foto mostra a imagem circular (object-cover) no lugar da inicial", () => {
    const { container } = renderUser({ avatarUrl: "https://cdn.usebrasko.com.br/t1/avatar/u-1.webp" });
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("https://cdn.usebrasko.com.br/t1/avatar/u-1.webp");
    expect(img.className).toContain("rounded-full");
    expect(img.className).toContain("object-cover");
    expect(screen.queryByTestId("sidebar-user-initial")).toBeNull();
  });

  it("foto que não carrega volta para a inicial (nunca imagem quebrada)", () => {
    const { container } = renderUser({ avatarUrl: "https://cdn.usebrasko.com.br/quebrada.webp" });
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("sidebar-user-initial").textContent).toBe("K");
  });
});

describe("Sair é um botão irmão, isolado do link", () => {
  it("o botão NÃO está dentro do link nem o link dentro do botão", () => {
    renderUser();
    expect(link().contains(logout())).toBe(false);
    expect(logout().contains(link())).toBe(false);
    expect(logout().type).toBe("button");
    expect(logout().tagName).toBe("BUTTON");
    expect(logout().parentElement).toBe(link().parentElement); // irmãos no mesmo contêiner
  });

  it("tem aria-label e o hover vermelho discreto", () => {
    renderUser();
    expect(logout().getAttribute("aria-label")).toBe("Sair da conta");
    expect(logout().className).toContain("hover:bg-red-500/10");
    expect(logout().className).toContain("hover:text-red-400");
  });

  it("clicar em Sair desloga e NÃO navega para o perfil", async () => {
    const { onLogout, onNavigate } = renderUser();
    await userEvent.setup().click(logout());
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("clicar no perfil navega (e fecha o menu no celular) e NÃO desloga", async () => {
    const { onLogout, onNavigate } = renderUser();
    // jsdom não navega: evita o aviso de "not implemented: navigation".
    link().addEventListener("click", (e) => e.preventDefault());
    await userEvent.setup().click(link());
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onLogout).not.toHaveBeenCalled();
  });

  it("durante a saída o botão fica travado (sem clique duplo)", () => {
    renderUser({ loggingOut: true });
    expect(logout().disabled).toBe(true);
  });
});
