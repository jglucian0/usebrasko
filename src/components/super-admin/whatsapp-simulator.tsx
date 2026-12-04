import type { StoreSimulation } from "@/infra/super-admin/whatsapp-simulator";
import type { SimulatedMessage } from "@/infra/whatsapp/simulation";
import { cn } from "@/lib/utils";

const card = "rounded-2xl border border-white/10 bg-white/[0.03] p-4";

function Chat({ title, messages }: { title: string; messages: SimulatedMessage[] }) {
  return (
    <section className={card}>
      <h2 className="mb-3 text-sm font-bold text-white">{title}</h2>
      <ol className="space-y-2 rounded-xl bg-[#0B141A] p-3">
        {messages.map((m, i) => (
          <li key={i} className={cn("flex flex-col", m.from === "customer" ? "items-end" : "items-start")}>
            {m.title ? <span className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{m.title}</span> : null}
            <div className={cn("max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm text-slate-100", m.from === "customer" ? "bg-[#005C4B]" : "bg-[#202C33]")}>
              {m.body}
              {m.button ? <div className="mt-2 border-t border-white/10 pt-2 text-center text-sm font-semibold text-[#53BDEB]">{m.button.label}</div> : null}
            </div>
            {m.button?.url ? <span className="mt-1 break-all text-[11px] text-slate-500">{m.button.url}</span> : null}
            {m.payload ? (
              <details className="mt-1 w-full text-[11px] text-slate-500">
                <summary className="cursor-pointer">Payload enviado à Meta</summary>
                <pre className="mt-1 overflow-x-auto rounded-lg bg-black/40 p-2 text-slate-300">{JSON.stringify(m.payload, null, 2)}</pre>
              </details>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Mostra como a conversa de uma loja chega ao cliente. Só leitura: nada é enviado nem gravado. */
export function WhatsappSimulator({ data }: { data: StoreSimulation }) {
  const { store, attendant, simulation } = data;
  return (
    <div className="space-y-4">
      <section className={cn(card, "text-sm text-slate-300")}>
        <p className="font-bold text-white">{store.name}</p>
        <p>
          Atendente: {attendant} • {store.statusText}
        </p>
        <p>Telefone público: {store.publicPhone ?? "não cadastrado"}</p>
        <p>Endereço público: {store.address ?? (store.pickup ? "não cadastrado" : "oculto (só delivery)")}</p>
        <p>{store.hoursLines.join(" • ")}</p>
        {simulation.warnings.length > 0 ? (
          <ul className="mt-2 list-disc pl-5 text-amber-300">
            {simulation.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        ) : null}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Chat title="Pedido de cardápio (cliente novo)" messages={simulation.newCustomer} />
        <Chat title="Cliente que já pediu" messages={simulation.returningCustomer} />

        <section className={card}>
          <h2 className="mb-3 text-sm font-bold text-white">Cardápio Rápido (abre pelo botão)</h2>
          {simulation.menu.length === 0 ? <p className="text-sm text-slate-400">Cardápio vazio.</p> : null}
          <div className="max-h-96 space-y-3 overflow-y-auto">
            {simulation.menu.map((category) => (
              <div key={category.name}>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-400">{category.name}</p>
                <ul>
                  {category.products.map((p, i) => (
                    <li key={`${p.name}-${i}`} className="flex justify-between gap-3 border-b border-white/5 py-1 text-sm text-slate-200">
                      <span>
                        {p.name}
                        {p.addons.length > 0 ? <span className="block text-[11px] text-slate-500">{p.addons.join(", ")}</span> : null}
                      </span>
                      <span className="shrink-0 font-semibold">{p.price}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className={card}>
          <h2 className="mb-3 text-sm font-bold text-white">Pedido de exemplo</h2>
          {simulation.order ? (
            <div className="space-y-1 text-sm text-slate-200">
              {simulation.order.lines.map((l, i) => (
                <p key={i}>{l}</p>
              ))}
              <p className="pt-2 text-slate-400">{simulation.order.deliveryType === "DELIVERY" ? "Entrega (primeira faixa)" : "Retirada"}</p>
              <p>
                Subtotal {simulation.order.subtotal} • Frete {simulation.order.fee}
              </p>
              <p className="font-bold">Total {simulation.order.total}</p>
            </div>
          ) : (
            <p className="text-sm text-slate-400">Sem produto disponível para montar um pedido.</p>
          )}
        </section>
      </div>

      {simulation.afterOrder.length > 0 ? <Chat title="Avisos do pedido" messages={simulation.afterOrder} /> : null}
    </div>
  );
}
