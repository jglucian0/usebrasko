"use client";

import { Bot, Blocks, CreditCard, LayoutGrid, Link2, Plug, Printer, Store, Users } from "lucide-react";
import { useState, type ReactNode } from "react";

import type { ConfigTab } from "./config-tab-ids";
import { PageHeader } from "./page-header";
import { TabBar, type TabItem } from "./tab-bar";

const TABS: readonly TabItem<ConfigTab>[] = [
  { id: "loja", label: "Loja & Horários", icon: <Store className="h-4 w-4" /> },
  { id: "bot", label: "Bot & IA", icon: <Bot className="h-4 w-4" /> },
  { id: "impressao", label: "Impressão", icon: <Printer className="h-4 w-4" /> },
  { id: "salao", label: "Salão & Mesas", icon: <LayoutGrid className="h-4 w-4" /> },
  { id: "equipe", label: "Equipe & Entregadores", icon: <Users className="h-4 w-4" /> },
  { id: "pagamentos", label: "Pagamentos", icon: <CreditCard className="h-4 w-4" /> },
  { id: "integracoes", label: "Integrações", icon: <Plug className="h-4 w-4" /> },
  { id: "modulos", label: "Módulos & Recursos", icon: <Blocks className="h-4 w-4" /> },
  { id: "links", label: "Página de links", icon: <Link2 className="h-4 w-4" /> },
];

/**
 * Configurações em abas internas. Todos os painéis ficam MONTADOS (só escondidos), então o que foi digitado
 * numa aba não se perde ao trocar de aba; a aba "Loja & Horários" ainda mostra a barra de "alterações não salvas"
 * em qualquer aba e o navegador avisa ao fechar a página com alterações pendentes. Cada aba salva o próprio bloco.
 */
export function ConfigTabs({
  initial,
  panels,
}: {
  initial: ConfigTab;
  panels: Record<ConfigTab, ReactNode>;
}) {
  const [tab, setTab] = useState<ConfigTab>(initial);

  function select(next: ConfigTab) {
    setTab(next);
    try {
      window.history.replaceState(null, "", next === "loja" ? window.location.pathname : `?aba=${next}`);
    } catch {
      /* a URL é só conveniência */
    }
  }

  return (
    <div className="space-y-6 pb-24">
      <PageHeader
        title="Configurações"
        description="Loja e horários, bot de atendimento, impressão de comandas e equipe."
        tabs={<TabBar label="Seções das configurações" tabs={TABS} value={tab} onChange={select} />}
      />
      {TABS.map(({ id }) => (
        <div key={id} role="tabpanel" hidden={tab !== id} className="space-y-6">
          {panels[id]}
        </div>
      ))}
    </div>
  );
}
