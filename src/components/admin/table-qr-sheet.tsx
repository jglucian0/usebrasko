"use client";

import { Printer } from "lucide-react";
import QRCode from "qrcode";
import { useMemo } from "react";

export type QrSheetTable = { id: string; label: string; area: string | null; qrToken: string };

/** QR em SVG (nítido em qualquer impressora, sem depender de imagem externa). */
function QrSvg({ value }: { value: string }) {
  const { size, path } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
    return { size: n, path: d };
  }, [value]);
  return (
    <svg viewBox={`-2 -2 ${size + 4} ${size + 4}`} className="h-full w-full" shapeRendering="crispEdges" role="img" aria-label={`QR Code ${value}`}>
      <rect x="-2" y="-2" width={size + 4} height={size + 4} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

/**
 * Folha de QR Codes das mesas para imprimir (A4, 2 por linha). Cada QR aponta para `/mesa/<token>`; o token é aleatório
 * e estável: reimprimir não muda o QR, e quem só vê o número da mesa não consegue adivinhar o endereço.
 */
export function TableQrSheet({ tables, origin, storeName }: { tables: QrSheetTable[]; origin: string; storeName: string }) {
  return (
    <div className="mx-auto max-w-4xl p-4">
      <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-slate-600">
          {tables.length} QR Code(s). Imprima em A4 e recorte ou cole em um display de mesa.
        </p>
        <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white">
          <Printer className="h-4 w-4" /> Imprimir
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 print:gap-3">
        {tables.map((t) => (
          <div key={t.id} className="flex break-inside-avoid flex-col items-center rounded-2xl border-2 border-dashed border-slate-300 p-5 text-center text-black">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">{storeName}</p>
            <p className="mt-1 text-4xl font-extrabold">Mesa {t.label}</p>
            <div className="my-3 h-44 w-44">
              <QrSvg value={`${origin}/mesa/${t.qrToken}`} />
            </div>
            <p className="text-sm font-bold">Aponte a câmera do celular</p>
            <p className="text-xs text-slate-500">e peça direto da mesa, sem fila</p>
          </div>
        ))}
      </div>
    </div>
  );
}
