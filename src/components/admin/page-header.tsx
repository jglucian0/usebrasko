import type { ReactNode } from "react";

/** Cabeçalho padrão das telas do admin: título, subtítulo curto, abas e a ação primária à direita. */
export function PageHeader({
  title,
  description,
  tabs,
  actions,
}: {
  title: string;
  description?: string;
  /** Abas da tela (ex.: Produtos / Cupons), exibidas abaixo do título. */
  tabs?: ReactNode;
  /** Ação primária e secundárias (ex.: "+ Novo pedido", "Exportar CSV"). */
  actions?: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          {description ? <p className="mt-1 max-w-3xl text-sm text-slate-500">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {tabs}
    </div>
  );
}
