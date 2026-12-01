// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CitySuggestion } from "@/core/delivery/city";

import { CityPicker } from "./city-picker";

const MANOEL: CitySuggestion = { id: "R298021", name: "Manoel Ribas", uf: "PR", label: "Manoel Ribas - PR", lat: -24.5177239, lon: -51.6685729 };
const MARINGA: CitySuggestion = { id: "R1", name: "Maringá", uf: "PR", label: "Maringá - PR", lat: -23.4205, lon: -51.9333 };

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function answer(results: CitySuggestion[]) {
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ results }) });
}

/** Pai mínimo: guarda o texto e a cidade escolhida, como o assistente faz. */
function Harness({ onPick, initial = "" }: { onPick: (c: CitySuggestion) => void; initial?: string }) {
  const [text, setText] = useState(initial);
  const [confirmed, setConfirmed] = useState(false);
  return createElement(CityPicker, {
    value: text,
    confirmed,
    onTextChange: (t: string) => {
      setText(t);
      setConfirmed(false);
    },
    onPick: (c: CitySuggestion) => {
      setText(c.label);
      setConfirmed(true);
      onPick(c);
    },
  });
}

const box = () => screen.getByRole("combobox", { name: "Cidade de atendimento" }) as HTMLInputElement;

describe("busca de cidade", () => {
  it("digitar procura no servidor e mostra a cidade certa; escolher entrega o centro do município", async () => {
    answer([MANOEL]);
    const onPick = vi.fn();
    const user = userEvent.setup();
    render(createElement(Harness, { onPick }));
    await user.type(box(), "Manoel Ribas");

    expect(await screen.findByRole("option", { name: /Manoel Ribas - PR/ })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1); // uma busca só, depois de parar de digitar
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/admin/cities?q=Manoel%20Ribas");

    await user.click(screen.getByRole("option", { name: /Manoel Ribas - PR/ }).querySelector("button")!);
    expect(onPick).toHaveBeenCalledWith(MANOEL); // lat/lon de Manoel Ribas, não de Maringá
    expect(box().value).toBe("Manoel Ribas - PR");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByLabelText("Cidade confirmada")).toBeTruthy();
  });

  it("não busca com menos de 2 letras nem ao abrir a tela já preenchida", async () => {
    const user = userEvent.setup();
    render(createElement(Harness, { onPick: vi.fn(), initial: "Maringá - PR" }));
    await new Promise((r) => setTimeout(r, 500));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.clear(box());
    await user.type(box(), "M");
    await new Promise((r) => setTimeout(r, 500));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("teclado: seta para baixo e Enter escolhem a sugestão", async () => {
    answer([MANOEL, MARINGA]);
    const onPick = vi.fn();
    const user = userEvent.setup();
    render(createElement(Harness, { onPick }));
    await user.type(box(), "Ma");
    await screen.findByRole("listbox");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onPick).toHaveBeenCalledWith(MARINGA);
  });

  it("nenhuma cidade encontrada avisa em vez de ficar em branco", async () => {
    answer([]);
    const user = userEvent.setup();
    render(createElement(Harness, { onPick: vi.fn() }));
    await user.type(box(), "Xyzzy");
    expect(await screen.findByText(/Nenhuma cidade encontrada/)).toBeTruthy();
  });

  it("serviço de mapas fora do ar mostra o aviso e não escolhe nada", async () => {
    fetchMock.mockResolvedValue({ ok: false });
    const onPick = vi.fn();
    const user = userEvent.setup();
    render(createElement(Harness, { onPick }));
    await user.type(box(), "Manoel");
    expect(await screen.findByText(/Não foi possível buscar cidades agora/)).toBeTruthy();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("texto digitado sem escolher da lista não conta como cidade confirmada", async () => {
    answer([MANOEL]);
    const user = userEvent.setup();
    render(createElement(Harness, { onPick: vi.fn() }));
    await user.type(box(), "Manoel Ribas");
    await screen.findByRole("listbox");
    await user.keyboard("{Escape}");
    expect(screen.queryByLabelText("Cidade confirmada")).toBeNull();
    await waitFor(() => expect(screen.getByText(/Escolha a cidade na lista/)).toBeTruthy());
  });
});
