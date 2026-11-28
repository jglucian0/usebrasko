import type { OpeningHours } from "@/core/store/opening-hours";

/** Fatos lidos do banco/ambiente; a regra abaixo é pura. */
export type OnboardingFacts = {
  /** Endereço da loja preenchido. */
  hasAddress: boolean;
  /** O dono já salvou as faixas/raio de entrega (não é só o padrão). */
  deliveryRulesSaved: boolean;
  openingHours: Partial<OpeningHours> | null | undefined;
  activeProducts: number;
  /** Asaas (Pix) ou WhatsApp com credenciais configuradas. */
  paymentOrWhatsappConnected: boolean;
  /** O dono salvou a tela de impressão/modo de operação ao menos uma vez. */
  printReviewed: boolean;
  /** Atende só retirada: não exige faixas de frete. */
  pickupOnly?: boolean;
  /** O dono escolheu começar recebendo na entrega (dinheiro/maquininha): não exige Asaas/WhatsApp. */
  paymentOnDelivery?: boolean;
};

export type OnboardingStepId = "delivery" | "hours" | "menu" | "connections" | "printing";

export type OnboardingStep = { id: OnboardingStepId; title: string; description: string; href: string; done: boolean };

export type OnboardingProgress = { steps: OnboardingStep[]; doneCount: number; total: number; complete: boolean };

export const MIN_ACTIVE_PRODUCTS = 3;

export function hasOpeningHours(hours: OnboardingFacts["openingHours"]): boolean {
  if (!hours) return false;
  return Object.values(hours).some((d) => d?.enabled === true && Boolean(d.open) && Boolean(d.close) && d.open !== d.close);
}

export function computeOnboarding(facts: OnboardingFacts): OnboardingProgress {
  const steps: OnboardingStep[] = [
    {
      id: "delivery",
      title: "Endereço e entrega",
      description: "Informe o endereço da loja e o raio/faixas de frete.",
      href: "/admin/entregas",
      done: facts.hasAddress && (facts.pickupOnly === true || facts.deliveryRulesSaved),
    },
    {
      id: "hours",
      title: "Horário de funcionamento",
      description: "Defina os dias e horários em que a loja abre.",
      href: "/admin/config?aba=loja",
      done: hasOpeningHours(facts.openingHours),
    },
    {
      id: "menu",
      title: `Cardápio com ${MIN_ACTIVE_PRODUCTS} produtos`,
      description: `Cadastre pelo menos ${MIN_ACTIVE_PRODUCTS} produtos ativos.`,
      href: "/admin/cardapio",
      done: facts.activeProducts >= MIN_ACTIVE_PRODUCTS,
    },
    {
      id: "connections",
      title: "Pagamento e WhatsApp",
      description: "Conecte o Pix (Asaas) ou o WhatsApp.",
      href: "/admin/config?aba=bot",
      done: facts.paymentOrWhatsappConnected || facts.paymentOnDelivery === true,
    },
    {
      id: "printing",
      title: "Impressão e operação",
      description: "Confira a impressão das comandas e o modo de operação.",
      href: "/admin/config?aba=impressao",
      done: facts.printReviewed,
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  return { steps, doneCount, total: steps.length, complete: doneCount === steps.length };
}
