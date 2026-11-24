"use client";

import QRCode from "qrcode";
import { useMemo } from "react";

/** QR da comanda (SVG síncrono, sai nítido em qualquer impressora): o entregador lê no app para assumir a entrega. */
export function TicketQr({ value, label }: { value: string; label: string }) {
  const { size, path } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
    return { size: n, path: d };
  }, [value]);

  return (
    <div className="mt-2 flex flex-col items-center gap-0.5">
      <svg viewBox={`-2 -2 ${size + 4} ${size + 4}`} className="h-24 w-24" shapeRendering="crispEdges" role="img" aria-label="QR Code da comanda">
        <rect x="-2" y="-2" width={size + 4} height={size + 4} fill="#fff" />
        <path d={path} fill="#000" />
      </svg>
      <p className="text-[11px] font-bold">{label}</p>
    </div>
  );
}
