import { describe, expect, it } from "vitest";

import { buildDomainIndex, findTenantInIndex } from "./domain-index";
import { classifyHost, type HostConfig } from "./host";

const config: HostConfig = { baseDomain: "usebrasko.com.br", panelHost: "app.usebrasko.com.br" };
const index = buildDomainIndex(
  [
    { id: "t-pass", slug: "passaporteburguer", name: "Passaporte Burguer", customDomain: null },
    { id: "t-divino", slug: "divinoburguer", name: "Divino Burguer", customDomain: "Divino.com.br" },
  ],
  [{ tenantId: "t-pass", host: "www.passaporteburguer.com.br" }, { tenantId: "t-pass", host: "passaporteburguer.com.br" }],
);
const find = (host: string, strict = false) => findTenantInIndex(index, classifyHost(host, config), "passaporteburguer", strict)?.id ?? null;

describe("índice de endereços", () => {
  it("normaliza e junta domínios (inclusive o antigo custom_domain), sem repetir", () => {
    expect(index.tenants[0].hosts).toEqual(["passaporteburguer.com.br"]);
    expect(index.tenants[1].hosts).toEqual(["divino.com.br"]);
  });

  it("subdomínio da plataforma resolve pelo slug", () => {
    expect(find("divinoburguer.usebrasko.com.br")).toBe("t-divino");
  });
  it("subdomínio inexistente é nenhuma loja (404) e nunca cai na loja padrão", () => {
    expect(find("naoexiste.usebrasko.com.br")).toBeNull();
    expect(find("naoexiste.usebrasko.com.br", true)).toBeNull();
  });
  it("domínio próprio, com e sem www, resolve a loja dona", () => {
    expect(find("passaporteburguer.com.br")).toBe("t-pass");
    expect(find("www.passaporteburguer.com.br")).toBe("t-pass");
  });
  it("painel.<domínio> resolve a loja dona do domínio", () => {
    expect(find("painel.passaporteburguer.com.br")).toBe("t-pass");
    expect(find("painel.divino.com.br")).toBe("t-divino");
  });
  it("painel.<domínio desconhecido> nunca cai na loja padrão", () => {
    expect(find("painel.desconhecida.com.br")).toBeNull();
  });
  it("domínio desconhecido cai na padrão, ou em nada no modo estrito", () => {
    expect(find("qualquer.workers.dev")).toBe("t-pass");
    expect(find("qualquer.workers.dev", true)).toBeNull();
  });
  it("painel único e domínio raiz da plataforma não têm loja", () => {
    expect(find("app.usebrasko.com.br")).toBeNull();
    expect(find("usebrasko.com.br")).toBeNull();
    expect(find("www.usebrasko.com.br")).toBeNull();
  });
});
