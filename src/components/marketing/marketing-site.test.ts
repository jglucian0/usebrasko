/** O site institucional renderiza sem banco, sem loja e sem citar nenhum cliente; e só existe no domínio raiz. */
import { existsSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { FEATURE_SLUGS } from "@/core/platform-site/routes";
import { DEMO_COLUMNS } from "@/core/platform-site/demo-pipeline";
import { ABOUT, COMPARISON, FAQ, PLANS, PLANS_PAGE, MALU, MEGA_MENU, ONBOARDING, PROOF, SECURITY, SHOWCASE } from "@/data/marketing-content";
import { DEMO_ATTENDANT, DEMO_CONVERSATIONS, DEMO_MESSAGES, MALU_FACE, MALU_IMAGE } from "@/data/marketing-demo";
import { FEATURE_PAGES } from "@/data/marketing-features";
import { INTEGRATIONS, JOURNEY_SECTION } from "@/data/marketing-journey";
import { STORIES, STORIES_SECTION } from "@/data/marketing-stories";

const { dbTouched, site } = vi.hoisted(() => ({ dbTouched: vi.fn(), site: vi.fn() }));

vi.mock("@/infra/db", () => ({ db: new Proxy({}, { get: () => (dbTouched(), undefined) }) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/infra/seo/request-seo", () => ({ getRequestSite: () => site() }));

import MarketingLayout from "@/app/(marketing)/layout";
import PlansPage from "@/app/(marketing)/planos/page";
import AboutPage from "@/app/(marketing)/sobre/page";
import { buildBotBrand } from "@/core/store/bot-brand";
import { buildDirectMenuReply } from "@/infra/whatsapp/start-flow";
import { isDirectMenuIntent } from "@/infra/whatsapp/intent";

import { FeatureView } from "./feature-page";
import { FeatureScreen } from "./feature-screen";
import { MarketingHome } from "./home";
import { Stories } from "./stories";
import { LossCalculator } from "./loss-calculator";
import { PlanTeaser } from "./plan-teaser";
import { Pricing } from "./pricing";
import { MarketingShell } from "./marketing-shell";

const contact = { loginUrl: "https://app.usebrasko.com.br/admin/login", salesWhatsAppUrl: null };
const TENANT_WORDS = /passaporte|maring[áa]|divino|armaz[ée]m|carimbo/i;
const html = (node: ReactNode) => renderToStaticMarkup(createElement(MarketingShell, { contact, children: node }));

describe("home institucional", () => {
  const page = html(createElement(MarketingHome, { origin: "https://usebrasko.com.br", contact }));

  it("traz as seções na ordem, o painel com os status e o login do lojista", () => {
    for (const text of ["WhatsApp com IA (Malu)", "Do pedido ao lucro. O sistema completo que", "Criar minha loja agora", "Ver planos", 'href="/planos"', "Aceitar Pedido", ...DEMO_COLUMNS.map((c) => c.title), "Novo Pedido", "Histórico Hoje", "Fidelidade", "Sua Loja", "#106", "Ver pino", "Cartão na entrega", "Concluir Retirada", "Mesa 04", "Loja Aberta", "Conheça a Malu.", "Já vai incluso na Brasko", "Cardápio Rápido", "Bipar comanda", "DRE do mês", "5 em 1", contact.loginUrl]) {
      expect(page).toContain(text);
    }
    for (const item of FAQ) expect(page).toContain(item.question);
    const order = ["inicio", "modulos", "perdas", "indicadores", "malu", "jornada", "integracoes", "historias", "comparativo", "seguranca", "implantacao", "faq", "comecar"].map((id) => page.indexOf(`id="${id}"`));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(page.match(/<h1[ >]/g)).toHaveLength(1);
    expect(page).not.toMatch(/>Milhas</);
  });

  it("sete frentes com quatro benefícios, Malu com cinco ações e seis capacidades", () => {
    expect(SHOWCASE.tabs).toHaveLength(7);
    for (const tab of SHOWCASE.tabs) {
      expect(tab.benefits).toHaveLength(4);
      expect(page).toContain(tab.title);
    }
    expect(MALU.actions).toHaveLength(5);
    expect(page).toContain(MALU_IMAGE.alt);
    for (const file of [MALU_IMAGE.src, MALU_FACE]) expect(existsSync(`public${file}`)).toBe(true);
    expect(MALU.capabilities).toHaveLength(6);
    for (const action of MALU.actions) expect(DEMO_CONVERSATIONS[action.id].length).toBeGreaterThan(0);
    expect(PROOF.kpis).toHaveLength(4);
    expect(SECURITY.pillars.map((p) => p.number)).toEqual(["01", "02", "03"]);
    expect(ONBOARDING.cards).toHaveLength(4);
    expect(COMPARISON.rows).toHaveLength(5);
    expect(MEGA_MENU).toHaveLength(12);
    expect(JOURNEY_SECTION.stages).toHaveLength(4);
    expect(INTEGRATIONS.orbit).toHaveLength(10);
    for (const item of [...INTEGRATIONS.orbit.map((i) => i.name), ...INTEGRATIONS.also]) expect(page).toContain(item);
  });

  it("integração que ainda não existe aparece como Em breve", () => {
    const soon = INTEGRATIONS.orbit.filter((i) => i.soon).map((i) => i.name);
    expect(soon).toEqual(["iFood", "99 Food", "Google Tag Manager", "Foody", "Colibri"]);
    expect(page.match(/>Em breve</g)).toHaveLength(soon.length);
  });

  it("não promete o que o sistema não faz e avisa do custo das mensagens", () => {
    expect(page).toContain("cobrados por ela");
    expect(page).toContain("depende da liberação");
    expect(page).toContain("responder PARAR");
  });

  it("fala a língua do dono da loja, sem jargão de programador", () => {
    const features = FEATURE_SLUGS.map((slug) => html(createElement(FeatureView, { page: FEATURE_PAGES[slug], contact }))).join(" ");
    const visible = `${page} ${features}`.replace(/<[^>]+>/g, " ");
    expect(visible).not.toMatch(/tenant|cloudflare|\bneon\b|postgres|\bAES\b|\b2FA\b|\bKDS\b|\bOFX\b|\bXML\b|\bUTM\b|\bCAPI\b|\bAPI\b/i);
  });

  it("o simulador de /planos continua tratando a recompra como cenário", () => {
    const simulator = renderToStaticMarkup(createElement(LossCalculator, { salesWhatsAppUrl: null }));
    for (const text of ['id="simulador"', "Cenário, não garantia", "Impacto mensal no caixa", "R$ 9.550 a R$ 11.200"]) expect(simulator).toContain(text);
  });

  it("não vaza dado de loja nem abre o banco", () => {
    expect(page).not.toMatch(TENANT_WORDS);
    expect(JSON.stringify([FEATURE_PAGES, MALU, SHOWCASE, DEMO_CONVERSATIONS, MEGA_MENU, FAQ])).not.toMatch(TENANT_WORDS);
    expect(dbTouched).not.toHaveBeenCalled();
  });

  it("títulos sem serifa nem itálico", () => {
    expect(page).toContain("brasko-hl");
    expect(page).not.toMatch(/<em[ >]|brasko-serif|\bitalic\b/);
  });

  it("sem WhatsApp comercial configurado não existe link wa.me", () => {
    expect(page).not.toContain("wa.me");
    const withSales = html(createElement(MarketingHome, { origin: "https://usebrasko.com.br", contact: { ...contact, salesWhatsAppUrl: "https://wa.me/5500000000000" } }));
    expect(withSales).toContain("Falar no WhatsApp");
  });
});

describe("histórias de clientes", () => {
  it("sem vídeo: só espaços reservados, sem nome de loja, resultado ou número inventado", () => {
    const section = renderToStaticMarkup(createElement(Stories));
    expect(section).toContain("Vídeo em breve");
    expect(section).toContain(STORIES_SECTION.emptyText);
    expect(section).not.toContain("<video");
    expect(JSON.stringify([STORIES_SECTION, STORIES])).not.toMatch(/d+s*(%|mil|milh)/i);
  });

  it("com vídeo: mostra só os publicados", () => {
    const section = renderToStaticMarkup(createElement(Stories, { items: [{ tag: "Pizzaria", store: "Loja Teste", video: "/stories/a.mp4" }, { tag: "Reservado" }] }));
    expect(section).toContain("/stories/a.mp4");
    expect(section).toContain("Loja Teste");
    expect(section).toContain(STORIES_SECTION.text);
    expect(section).not.toContain("Reservado");
    expect(section).not.toContain("Vídeo em breve");
  });
});

describe("origem na operação real", () => {
  const home = html(createElement(MarketingHome, { origin: "https://usebrasko.com.br", contact }));
  const about = html(createElement(AboutPage));

  it("a Home conta a origem sem citar loja nenhuma", () => {
    for (const text of ["Nascido no balcão. Feito para quem", "vive de pedido.", "não em laboratório"]) expect(home).toContain(text);
    expect(home).not.toContain("Feito para quem vende comida");
    expect(home).not.toMatch(TENANT_WORDS);
  });

  it("/sobre traz os três pilares, os valores e o caminho para /comecar", () => {
    expect(ABOUT.origin.pillars).toHaveLength(3);
    for (const pillar of ABOUT.origin.pillars) expect(about).toContain(pillar.title);
    for (const value of ABOUT.values) expect(about).toContain(value.title);
    expect(about).toContain('href="/comecar"');
    expect(about.match(/<h1[ >]/g)).toHaveLength(1);
    expect(about).not.toMatch(TENANT_WORDS);
    expect(about.replace(/<[^>]+>/g, " ")).not.toMatch(/\bKDS\b|\bAPI\b|tenant/i);
    expect(dbTouched).not.toHaveBeenCalled();
  });
});

describe("resumo do plano na Home", () => {
  const render = (plans?: typeof PLANS) => renderToStaticMarkup(createElement(PlanTeaser, { salesWhatsAppUrl: null, plans }));

  it("mostra a perda em R$ no mês e no ano, sem inventar mensalidade", () => {
    const block = render();
    for (const text of ["R$ 4.600", "R$ 55.200", "Sob consulta", 'href="/planos#simulador"', 'href="/planos"']) expect(block).toContain(text);
    expect(block).not.toContain("Descontada a mensalidade");
  });

  it("com preço, desconta a mensalidade do que sobra", () => {
    const block = render(PLANS.map((plan) => ({ ...plan, monthlyPriceCents: 20_000 })));
    expect(block).toContain("R$ 200");
    expect(block).toContain("R$ 4.400");
  });
});

describe("plano único", () => {
  const render = (plans?: typeof PLANS) => renderToStaticMarkup(createElement(Pricing, { salesWhatsAppUrl: null, plans }));

  it("sem preço cadastrado mostra Sob consulta e não inventa valor, teste grátis nem multa", () => {
    const block = render();
    for (const text of ["Plano único", "Sob consulta", "Consultar o meu valor", "com tudo incluso."]) expect(block).toContain(text);
    expect(block).not.toMatch(/\/mês|por dia|dias grátis|sem multa/i);
    for (const item of PLANS_PAGE.included) expect(block).toContain(item.title);
  });

  it("com preço, a faixa mostra a mensalidade e o valor por dia", () => {
    const block = render(PLANS.map((plan) => ({ ...plan, monthlyPriceCents: 12_000 })));
    for (const text of [">120<", "/mês", "R$ 4 por dia", "Até R$ 8.000 por mês", "Começar agora"]) expect(block).toContain(text);
    expect(block).not.toContain("Sob consulta");
  });

  it("a página /planos traz o plano, o simulador e o que é à parte", () => {
    const page = html(createElement(PlansPage));
    for (const id of ["plano", "simulador", "a-parte"]) expect(page).toContain(`id="${id}"`);
    expect(page.match(/<h1[ >]/g)).toHaveLength(1);
    expect(dbTouched).not.toHaveBeenCalled();
  });
});

describe("páginas de funcionalidade", () => {
  it.each(FEATURE_SLUGS)("%s renderiza comparativo, passo a passo e FAQ", (slug) => {
    const page = html(createElement(FeatureView, { page: FEATURE_PAGES[slug], contact }));
    expect(page).toContain("Sem Brasko");
    expect(page).toContain(FEATURE_PAGES[slug].highlights[0].title);
    expect(page).toContain("Como funciona");
    expect(page).toContain(FEATURE_PAGES[slug].faq[0].question);
    expect(page).not.toMatch(TENANT_WORDS);
  });

  it("toda âncora do mega-menu existe na página de destino", () => {
    for (const item of MEGA_MENU) {
      const [path, anchor] = item.href.split("#");
      const slug = path.split("/").pop() as (typeof FEATURE_SLUGS)[number];
      expect(FEATURE_SLUGS).toContain(slug);
      if (anchor) expect(FEATURE_PAGES[slug].highlights.map((h) => h.anchor)).toContain(anchor);
    }
  });
});

describe("telas das funcionalidades", () => {
  it.each(["whatsapp", "cardapio", "pedidos", "fidelidade", "relatorios"] as const)("%s renderiza sem banco e sem citar loja real", (id) => {
    const screen = renderToStaticMarkup(createElement(FeatureScreen, { id }));
    expect(screen).toContain("Tela com dados fictícios");
    expect(screen).not.toMatch(TENANT_WORDS);
    expect(dbTouched).not.toHaveBeenCalled();
  });
});

describe("a Malu da página é a do sistema", () => {
  it("a resposta ao pedido de cardápio é a do bot: uma mensagem só, com o botão", () => {
    const brand = buildBotBrand({ name: "Sua Loja", flagship: false, niche: "HAMBURGUERIA" });
    expect(isDirectMenuIntent(DEMO_MESSAGES.hello)).toBe(true);
    expect(buildDirectMenuReply({ greeting: "Boa noite", mode: "FIRST_TODAY", brand, attendant: DEMO_ATTENDANT })).toBe(DEMO_MESSAGES.menuBody);
    expect(DEMO_CONVERSATIONS.welcome[1]).toMatchObject({ from: "store", button: DEMO_MESSAGES.menuButton });
  });

  it("reativação e saldo vencendo saem dos modelos aprovados, sem variável sobrando", () => {
    expect(DEMO_MESSAGES.winback).toContain("bateu saudade do seu Smash Duplo?");
    expect(DEMO_MESSAGES.secondOrder).toContain("Curtiu o seu Smash Duplo?");
    expect(DEMO_MESSAGES.expiring).toContain("850 pontos");
    for (const messages of Object.values(DEMO_CONVERSATIONS)) for (const m of messages) expect(m.text).not.toMatch(/\{|\}/);
  });
});

describe("isolamento por endereço", () => {
  it.each(["STORE", "PRIVATE"])("endereço %s não abre o site institucional", async (kind) => {
    site.mockResolvedValue({ kind });
    await expect(MarketingLayout({ children: null })).rejects.toThrow("NOT_FOUND");
  });
  it("o domínio raiz abre", async () => {
    site.mockResolvedValue({ kind: "PLATFORM" });
    await expect(MarketingLayout({ children: null })).resolves.toBeTruthy();
  });
});
