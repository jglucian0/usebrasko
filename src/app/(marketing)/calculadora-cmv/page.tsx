import type { Metadata } from "next";

import { CmvCalculator } from "@/components/marketing/cmv-calculator";
import { CONTAINER, SectionHeading } from "@/components/marketing/ui";
import { CMV_PAGE } from "@/data/marketing-content";
import { getSiteContact } from "@/infra/platform-site/contact";
import { platformPageMetadata } from "@/infra/platform-site/metadata";

export function generateMetadata(): Metadata {
  return platformPageMetadata("/calculadora-cmv", "Calculadora de CMV grátis", CMV_PAGE.subtitle);
}

export default function CmvPage() {
  return (
    <section className={`${CONTAINER} py-20 lg:py-28`}>
      <SectionHeading as="h1" title={CMV_PAGE.title} text={CMV_PAGE.subtitle} />
      <div className="mt-16">
        <CmvCalculator salesWhatsAppUrl={getSiteContact().salesWhatsAppUrl} />
      </div>
      <div className="mx-auto mt-20 max-w-3xl text-sm leading-relaxed text-zinc-600">
        <h2 className="text-xl font-extrabold text-zinc-950">Como a conta é feita</h2>
        <p className="mt-3">CMV (R$) = Estoque Inicial + Compras − Estoque Final. CMV (%) = CMV ÷ Receita × 100. Use valores do mesmo mês e considere apenas mercadorias (ingredientes, bebidas e embalagens).</p>
        <p className="mt-3">As faixas são uma referência geral para alimentação; o ideal varia conforme o tipo de negócio.</p>
        <h2 className="mt-10 text-xl font-extrabold text-zinc-950">E dentro da Brasko</h2>
        <p className="mt-3">O estoque baixa sozinho a cada pedido, você lança as compras fotografando a notinha (e confere antes de salvar) e o financeiro mostra a diferença entre o custo esperado e o que foi gasto de verdade.</p>
      </div>
    </section>
  );
}
