// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PublicTenant } from "@/actions/storefront";

vi.mock("./hero", () => ({ Hero: () => createElement("div", { "data-testid": "passport-travel-hero" }) }));
vi.mock("./signature-showcase-hero", () => ({ SignatureShowcaseHero: () => createElement("div", { "data-testid": "signature-hero" }) }));

import { HeroSwitch } from "./hero-switch";

afterEach(cleanup);

function renderSwitch(over: { heroTheme?: string | null; flagship: boolean }) {
  const tenant = { heroTheme: over.heroTheme ?? null, brand: { flagship: over.flagship } } as unknown as PublicTenant;
  return render(createElement(HeroSwitch, { tenant, store: { isOpen: true, reason: "OPEN" }, zones: [], categories: [] }));
}

describe("HeroSwitch: isolamento do hero de viagem", () => {
  it("PASSPORT_TRAVEL renderiza só o PassportTravelHero", () => {
    renderSwitch({ heroTheme: "PASSPORT_TRAVEL", flagship: true });
    expect(screen.getByTestId("passport-travel-hero")).toBeTruthy();
    expect(screen.queryByTestId("signature-hero")).toBeNull();
  });

  it("loja sem tema salvo (qualquer uma) usa o hero original", () => {
    renderSwitch({ flagship: false });
    expect(screen.getByTestId("passport-travel-hero")).toBeTruthy();
    expect(screen.queryByTestId("signature-hero")).toBeNull();
  });

  it("STANDARD_SHOWCASE nunca renderiza o hero de viagem", () => {
    renderSwitch({ heroTheme: "STANDARD_SHOWCASE", flagship: false });
    expect(screen.getByTestId("signature-hero")).toBeTruthy();
    expect(screen.queryByTestId("passport-travel-hero")).toBeNull();
  });

});
