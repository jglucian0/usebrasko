/** Prévia estilo WhatsApp de uma mensagem do bot (balão recebido pelo cliente). Só visual: nada é enviado. */
export function WhatsAppPreview({ text, attendant, button }: { text: string; attendant: string; button?: string }) {
  return (
    <div className="space-y-1.5 rounded-xl bg-[#E5DDD5] p-3" aria-label="Prévia da mensagem no WhatsApp">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Prévia · {attendant}</p>
      <div className="max-w-[92%] rounded-lg rounded-tl-none bg-white px-3 py-2 text-sm text-slate-900 shadow-sm">
        <p className="whitespace-pre-line break-words">{text}</p>
        <p className="mt-1 text-right text-[10px] text-slate-400">18:32</p>
      </div>
      {button ? (
        <div className="max-w-[92%] rounded-lg bg-white px-3 py-2 text-center text-sm font-semibold text-sky-600 shadow-sm">{button}</div>
      ) : null}
      <p className="text-[10px] text-slate-500">Exemplo com cliente “Maria”, cupom VOLTA10 e abertura às 18h.</p>
    </div>
  );
}
