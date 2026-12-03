import { describe, expect, it } from "vitest";

import { buildPlatformHomeMetadata, buildPlatformJsonLd, buildPlatformMetadata, PLATFORM_SEO_CONFIG, platformOrigin } from "./platform";

const origin = platformOrigin("usebrasko.com.br");

describe("SEO institucional (usebrasko.com.br)", () => {
  it("a canônica é sempre o domínio raiz, sem www", () => {
    expect(origin).toBe("https://usebrasko.com.br");
    expect(platformOrigin("www.usebrasko.com.br")).toBe("https://usebrasko.com.br");
    expect(platformOrigin(undefined)).toBe("https://usebrasko.com.br");
  });

  it("metadados são da Brasko e não citam nenhuma loja", () => {
    const base = buildPlatformMetadata(origin, undefined);
    const home = buildPlatformHomeMetadata(origin);
    expect(home.title).toEqual({ absolute: "Brasko — Sistema de Delivery, Cardápio Digital, PDV e Pedidos no WhatsApp" });
    expect(home.alternates?.canonical).toBe("https://usebrasko.com.br/");
    expect(base.metadataBase?.toString()).toBe("https://usebrasko.com.br/");
    expect(PLATFORM_SEO_CONFIG.description).toMatch(/sem taxa por pedido/);
    expect(JSON.stringify([base, home])).not.toMatch(/passaporte|maring|armaz[ée]m|divino/i);
  });

  it("JSON-LD é de software e organização, nunca de restaurante", () => {
    const data = buildPlatformJsonLd(origin);
    expect(data["@graph"].map((n) => n["@type"])).toEqual(["Organization", "SoftwareApplication"]);
    expect(data["@graph"][1]).toMatchObject({ applicationCategory: "BusinessApplication" });
    expect(JSON.stringify(data)).not.toMatch(/Restaurant|passaporte/);
  });
});
