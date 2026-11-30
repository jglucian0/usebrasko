import { Lock } from "lucide-react";

import { loyaltyModeLabel, type LoyaltyProgram } from "@/core/loyalty/program";

import { loyaltyIconComponent } from "./loyalty-icon";

/**
 * Cabeçalho do programa de fidelidade: nome, mecânica e unidade são definidos pela plataforma e aparecem bloqueados
 * (só leitura) para o dono, que edita apenas percentuais, regras de acúmulo, validade e prêmios abaixo.
 */
export function LoyaltyHeader({ program }: { program: LoyaltyProgram }) {
  const Icon = loyaltyIconComponent(program.icon);
  return (
    <section
      data-testid="loyalty-header"
      className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FF5A1F]/10 text-[#FF5A1F]">
        <Icon className="h-6 w-6" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Programa de fidelidade</p>
        <h2 className="truncate text-lg font-bold text-slate-900">{program.name}</h2>
        <p className="text-sm text-slate-600">
          Mecânica: <strong>{loyaltyModeLabel(program.mode)}</strong> · Unidade: <strong>{program.unitLabel}</strong>
        </p>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <Lock className="h-3.5 w-3.5" aria-hidden />
        Definido pela Brasko. Para mudar o nome ou a mecânica, fale com o suporte.
      </p>
    </section>
  );
}
