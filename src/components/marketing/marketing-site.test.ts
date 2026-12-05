/** O site institucional renderiza sem banco, sem loja e sem citar nenhum cliente; e só existe no domínio raiz. */
import { existsSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { FEATURE_SLUGS } from "@/core/platform-site/routes";
import { DEMO_COLUMNS } from "@/core/platform-site/demo-pipeline";
import { ABOUT, CALCULATOR, COMPARISON, FAQ, HERO, PLANS, PLANS_PAGE, MALU, MEGA_MENU, PROOF, SECURITY, SHOWCASE, SIMULATOR } from "@/data/marketing-content";
import { DEMO_ATTENDANT, DEMO_CONVERSATIONS, DEMO_MESSAGES } from "@/data/marketing-demo";
import { FEATURE_PAGES } from "@/data/marketing-features";
import { INTEGRATIONS } from "@/data/marketing-integrations";
import { STORIES_SECTION, STORY_VIDEOS } from "@/data/marketing-stories";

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
import SignupPage from "@/app/(marketing)/comecar/page";
import DemoStorePage from "@/app/(marketing)/loja-modelo/page";
import PlansPage from "@/app/(marketing)/planos/page";
import AboutPage from "@/app/(marketing)/sobre/page";
import { buildBotBrand } from "@/core/store/bot-brand";
import { buildDirectMenuReply } from "@/infra/whatsapp/start-flow";
import { isDirectMenuIntent } from "@/infra/whatsapp/intent";

import { FeatureView } from "./feature-page";
import { FeatureScreen } from "./feature-screen";
import { MarketingHome } from "./home";
import { Stories } from "./stories";
import { ProfitCalculator } from "./profit-calculator";
import { Pricing } from "./pricing";
import { MarketingShell } from "./marketing-shell";

const contact = { loginUrl: "https://app.usebrasko.com.br/admin/login", salesWhatsAppUrl: null };
/* Nomes de produto que o dono pediu para aparecerem como são; o resto do texto segue sem jargão. */
const ALLOWED_TERMS = [...INTEGRATIONS.groups.flatMap((g) => g.items.map((i) => i.name)), "Cloudflare"];
const TENANT_WORDS = /passaporte|maring[áa]|divino|armaz[ée]m|carimbo/i;
const html = (node: ReactNode) => renderToStaticMarkup(createElement(MarketingShell, { contact, children: node }));

describe("home institucional", () => {
  const page = html(createElement(MarketingHome, { origin: "https://usebrasko.com.br", contact }));

  it("traz as dobras na ordem do funil, o painel com os status e o login do lojista", () => {
    for (const text of ["WhatsApp com IA (Malu)", "Transforme pedidos avulsos em clientes recorrentes", "Criar minha loja", COMPARISON.prompt, 'href="/comecar"', "Ver loja modelo ao vivo", 'href="/loja-modelo"', "Recompra • Malu IA", "Aceitar Pedido", ...DEMO_COLUMNS.map((c) => c.title), "Novo Pedido", "Histórico Hoje", "Fidelidade", "Sua Loja", "#105", "#106", "Ver pino", "Cartão na entrega", "Concluir Retirada", "Mesa 04", "Loja Aberta", "Malu IA", "Já vai incluso na Brasko", "Cardápio Rápido", "Bipar comanda", "DRE do mês", "5 em 1", "até 5 sistemas separados", "hospedado na rede da Cloudflare", contact.loginUrl]) {
      expect(page).toContain(text);
    }
    for (const item of FAQ) expect(page).toContain(item.question);
    const order = ["inicio", "calculadora", "malu", "modulos", "estoque", "integracoes", "historias", "indicadores", "comparativo", "seguranca", "faq", "comecar"].map((id) => page.indexOf(`id="${id}"`));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(page.match(/<h1[ >]/g)).toHaveLength(1);
    expect(page).not.toMatch(/>Milhas</);
  });

  it("a loja modelo abre em outra aba, sem tirar o visitante da página", () => {
    expect(page).toMatch(/<a href="\/loja-modelo"[^>]*target="_blank" rel="noopener noreferrer"/);
  });

  it("integrações com logotipo existente no disco ou desenho próprio", () => {
    const items = INTEGRATIONS.groups.flatMap((g) => g.items);
    for (const src of items.flatMap((i) => i.logos ?? [])) {
      expect(existsSync(`public${src}`), src).toBe(true);
      expect(page).toContain(`src="${src}"`);
    }
    for (const item of items) expect(Boolean(item.logos?.length) !== Boolean(item.icon), item.name).toBe(true);
  });

  it("destaca a nota que vira estoque, sempre com a aprovação do dono, e traz a montagem da rota", () => {
    for (const text of ["o estoque se cadastra", "Aprovar e Lançar na DRE", "nada entra no estoque sem a sua aprovação", "ficha técnica", "Traçar Rota Completa (3 paradas)", "Montar a rota de novo", "1ª PARADA"]) expect(page).toContain(text);
    expect(page).toMatch(/<span class="brasko-hl">Faça ele voltar\.<\/span>/);
  });

  it("sete frentes com quatro benefícios, Malu com cinco gatilhos e sem desenho de avatar", () => {
    expect(SHOWCASE.tabs).toHaveLength(7);
    expect(SHOWCASE.summary).toHaveLength(7);
    for (const item of SHOWCASE.summary) expect(page).toContain(item.label.replace(/&/g, "&amp;"));
    for (const tab of SHOWCASE.tabs) {
      expect(tab.benefits).toHaveLength(4);
      expect(page).toContain(tab.title);
    }
    expect(MALU.actions.map((a) => a.id)).toEqual(["welcome", "winback", "secondOrder", "expiring", "cart"]);
    for (const action of MALU.actions) expect(DEMO_CONVERSATIONS[action.id].length).toBeGreaterThan(0);
    expect(MALU.capabilities).toHaveLength(6);
    expect(page).toContain(MALU.transparency.title);
    expect(page).toContain("não é um plantão 24 horas");
    expect(page).not.toContain("/brasko/malu");
    expect(PROOF.kpis).toHaveLength(4);
    expect(SECURITY.pillars.map((p) => p.number)).toEqual(["01", "02", "03"]);
    expect(COMPARISON.rows).toHaveLength(5);
    expect(MEGA_MENU).toHaveLength(12);
    /* A aba inicial não repete o celular de WhatsApp da dobra da Malu. */
    const initial = SHOWCASE.tabs.findIndex((tab) => tab.id === SHOWCASE.defaultTab);
    expect(SHOWCASE.defaultTab).toBe("cardapio");
    expect(page).toContain(`id="frentes-tab-${initial}" aria-selected="true"`);
  });

  it("integrações sem selo Em breve e sem anunciar o que o sistema ainda não tem", () => {
    const names = INTEGRATIONS.groups.flatMap((g) => g.items.map((i) => i.name));
    expect(INTEGRATIONS.groups).toHaveLength(5);
    expect(names).toHaveLength(12);
    for (const name of names) expect(page).toContain(name.replace(/&/g, "&amp;"));
    expect(page).not.toMatch(/em breve/i);
    /* Quando uma destas existir no sistema, tire daqui e acrescente em marketing-integrations.ts. */
    expect(names.join(" ")).not.toMatch(/mercado ?pago|ifood|99 ?food|tag manager|foody|colibri/i);
    expect(page).not.toMatch(/cashback em dobro/i);
  });

  it("não promete o que o sistema não faz e avisa do custo das mensagens", () => {
    expect(page).toContain("cobrados por ela");
    expect(page).toContain("depende da liberação");
    expect(page).toContain("responder PARAR");
  });

  it("fala a língua do dono da loja, sem jargão de programador", () => {
    const features = FEATURE_SLUGS.map((slug) => html(createElement(FeatureView, { page: FEATURE_PAGES[slug], contact }))).join(" ");
    const text = `${page} ${features}`.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&");
    const visible = ALLOWED_TERMS.reduce((rest, term) => rest.split(term).join(" "), text);
    expect(visible).not.toMatch(/tenant|cloudflare|\bneon\b|postgres|\bAES\b|\b2FA\b|\bKDS\b|\bOFX\b|\bXML\b|\bUTM\b|\bCAPI\b|\bAPI\b/i);
  });

  it("a calculadora trata a recompra como cenário e leva o diagnóstico para /comecar", () => {
    const calculator = renderToStaticMarkup(createElement(ProfitCalculator)).replace(/\u00a0/g, " ");
    for (const text of ['id="simulador"', 'min="0" max="8000000"', 'max="2500"', SIMULATOR.note, "Potencial mensal de volta no seu caixa", "R$ 15.000 / mês", "500 clientes", "R$ 5k", ">1.200<", "R$ 3.450/mês", "+ R$ 4.125/mês", "+ R$ 7.295", "R$ 87.540", "R$ 280", "Acima de R$ 8.000 por mês", 'href="/comecar?faturamento=15000&amp;clientes=500&amp;ganho=7295"', CALCULATOR.plan.title, "Por menos de R$ 3,00/dia (R$ 89,90/mês)", "para lojas que faturam até R$ 3.000 por mês", "Cerca de 23 pedidos fora do marketplace já pagam a mensalidade de R$ 280", "Todos os 7 módulos inclusos, sem taxa por venda.", "Receber diagnóstico no WhatsApp", "Começar a partir de R$ 89,90/mês"]) expect(calculator).toContain(text);
    expect(calculator).not.toContain("emissor fiscal");
    expect(calculator).not.toMatch(/2 pedidos/);
    expect(calculator).not.toContain("Sob consulta<");
  });

  it("sem mensalidade publicada, a calculadora não inventa valor nem desconto", () => {
    const plans = PLANS.map((plan) => ({ ...plan, monthlyPriceCents: null, revenueShareBps: undefined }));
    const calculator = renderToStaticMarkup(createElement(ProfitCalculator, { plans })).replace(/\u00a0/g, " ");
    expect(calculator).not.toContain(CALCULATOR.plan.discounted);
    expect(calculator).toContain("+ R$ 7.575");
    expect(calculator).toContain(CALCULATOR.plan.ctaOnRequest);
    expect(calculator).not.toMatch(/Por menos de|já pagam a mensalidade/);
  });

  it("/comecar mostra o diagnóstico recebido e ignora parâmetro inválido", async () => {
    const withContext = html(await SignupPage({ searchParams: Promise.resolve({ faturamento: "20000", clientes: "600", ganho: "9550" }) })).replace(/\u00a0/g, " ");
    expect(withContext).toContain("Seu diagnóstico vai junto com o pedido");
    expect(withContext).toContain("Ganho estimado no simulador: R$ 9.550 por mês");
    const without = html(await SignupPage({ searchParams: Promise.resolve({ faturamento: "abc" }) }));
    expect(without).not.toContain("Seu diagnóstico");
  });

  it("a loja modelo renderiza sem banco e sem citar loja real", () => {
    const store = html(createElement(DemoStorePage));
    for (const text of ["Loja", "Smash Duplo Artesanal", "Fazer pedido de demonstração", "Nada é enviado nem cobrado"]) expect(store).toContain(text);
    expect(store).not.toMatch(TENANT_WORDS);
    expect(dbTouched).not.toHaveBeenCalled();
  });

  it("não vaza dado de loja nem abre o banco", () => {
    expect(page).not.toMatch(TENANT_WORDS);
    expect(JSON.stringify([FEATURE_PAGES, MALU, SHOWCASE, DEMO_CONVERSATIONS, MEGA_MENU, FAQ, STORY_VIDEOS, INTEGRATIONS])).not.toMatch(TENANT_WORDS);
    expect(dbTouched).not.toHaveBeenCalled();
  });

  it("títulos sem serifa nem itálico", () => {
    expect(page).toContain("brasko-hl");
    expect(page).not.toMatch(/<em[ >]|brasko-serif|\bitalic\b/);
  });

  it("sem WhatsApp comercial configurado não existe link wa.me", () => {
    expect(page).not.toContain("wa.me");
    const withSales = html(createElement(MarketingHome, { origin: "https://usebrasko.com.br", contact: { ...contact, salesWhatsAppUrl: "https://wa.me/5500000000000" } }));
    expect(withSales).toContain('href="https://wa.me/5500000000000"');
  });
});

describe("carrossel de vídeos", () => {
  it("sem videoUrl: cartões editoriais com segmento e destaque, sem <video> e sem resultado inventado", () => {
    expect(STORY_VIDEOS.every((s) => s.videoUrl === null && s.posterUrl === null)).toBe(true);
    expect(new Set(STORY_VIDEOS.map((s) => s.id)).size).toBe(STORY_VIDEOS.length);
    const section = renderToStaticMarkup(createElement(Stories));
    for (const text of [STORIES_SECTION.placeholder, STORIES_SECTION.emptyText, STORY_VIDEOS[0].segment, STORY_VIDEOS[0].metricHighlight!, STORY_VIDEOS[0].title]) expect(section).toContain(text);
    expect(section).not.toContain("<video");
    expect(section).not.toMatch(/em breve/i);
    /* Fora o "0% de comissão" do produto, nenhum percentual ou valor nos cartões sem vídeo. */
    expect(JSON.stringify(STORY_VIDEOS).replace("0% de comissão", "")).not.toMatch(/\d+\s*(%|mil\b|milh)|R\$/i);
  });

  it("com videoUrl: toca só os publicados, com capa, sem som e na própria página", () => {
    const published = { ...STORY_VIDEOS[0], id: "teste", title: "Loja Teste no ar", videoUrl: "/stories/a.mp4", posterUrl: "/stories/a.webp" };
    const section = renderToStaticMarkup(createElement(Stories, { items: [published, STORY_VIDEOS[1]] }));
    for (const text of ["<video", 'src="/stories/a.mp4"', 'poster="/stories/a.webp"', "muted", "playsInline", "Loja Teste no ar", STORIES_SECTION.text]) expect(section.toLowerCase()).toContain(text.toLowerCase());
    expect(section).not.toContain(STORY_VIDEOS[1].title);
    expect(section).not.toContain(STORIES_SECTION.placeholder);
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

describe("plano único", () => {
  const render = (plans?: typeof PLANS) => renderToStaticMarkup(createElement(Pricing, { salesWhatsAppUrl: null, plans }));

  it("sem preço cadastrado mostra Sob consulta e não inventa valor, teste grátis nem multa", () => {
    const block = render(PLANS.map((plan) => ({ ...plan, monthlyPriceCents: null, revenueShareBps: undefined })));
    for (const text of ["Plano único", "Sob consulta", "Consultar o meu valor", "com tudo incluso."]) expect(block).toContain(text);
    expect(block).not.toMatch(/\/mês|por dia|dias grátis|sem multa/i);
    for (const item of PLANS_PAGE.included) expect(block).toContain(item.title);
  });

  it("com preço, a faixa mostra a mensalidade e o valor por dia", () => {
    const block = render().replace(/\u00a0/g, " ");
    for (const text of [">89,90<", "/mês", "R$ 2,99 por dia", "Até R$ 3.000 por mês", "Começar agora", 'min="0" max="1500000"']) expect(block).toContain(text);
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
    expect(DEMO_CONVERSATIONS.secondOrder[0].text).toBe(DEMO_MESSAGES.secondOrder);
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
