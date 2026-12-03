import { AlertTriangle } from "lucide-react";

/** Aviso fixo no painel de uma loja suspensa (o motivo é do operador e não aparece aqui). */
export function SuspendedNotice() {
  return (
    <div role="alert" className="fixed inset-x-0 bottom-0 z-[60] flex items-start justify-center gap-2 bg-amber-500 px-4 py-3 text-center text-sm font-bold text-amber-950">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>Sua loja está suspensa: o cardápio aparece como fechado e não entram pedidos. Fale com a Brasko para reativar.</span>
    </div>
  );
}
