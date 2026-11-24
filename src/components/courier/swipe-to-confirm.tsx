"use client";

import { ChevronsRight } from "lucide-react";
import { useRef, useState } from "react";

import { clampSwipeOffset, isSwipeComplete, swipeProgress } from "@/core/courier/swipe";
import { cn } from "@/lib/utils";

const THUMB = 56;

/**
 * Botão de deslizar para confirmar: evita conclusão acidental no bolso ou na chuva. Acessível: é um slider,
 * e no teclado Enter/Espaço/seta para a direita confirma. O texto tem recuo maior que o polegar, então nunca
 * fica escondido por ele (nem em telas de 360px).
 */
export function SwipeToConfirm({ label, disabled, onConfirm }: { label: string; disabled?: boolean; onConfirm: () => void }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const startX = useRef<number | null>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  const maxOffset = () => Math.max(0, (trackRef.current?.clientWidth ?? 0) - THUMB - 8);

  function finish() {
    const done = isSwipeComplete(offset, maxOffset());
    startX.current = null;
    setDragging(false);
    setOffset(0);
    if (done && !disabled) onConfirm();
  }

  const progress = swipeProgress(offset, maxOffset());

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      aria-disabled={disabled}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") {
          e.preventDefault();
          onConfirm();
        }
      }}
      className={cn("relative h-16 touch-pan-y select-none overflow-hidden rounded-2xl bg-emerald-500/15 ring-1 ring-emerald-400/50", disabled && "opacity-50")}
    >
      <span
        className="pointer-events-none absolute inset-0 flex items-center justify-center pl-16 pr-6 text-center text-sm font-semibold leading-tight text-emerald-100"
        style={{ opacity: 1 - progress }}
      >
        {label}
      </span>
      <div
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          startX.current = e.clientX;
          setDragging(true);
        }}
        onPointerMove={(e) => {
          if (startX.current === null) return;
          setOffset(clampSwipeOffset(e.clientX - startX.current, maxOffset()));
        }}
        onPointerUp={finish}
        onPointerCancel={() => {
          startX.current = null;
          setDragging(false);
          setOffset(0);
        }}
        className={cn("absolute left-1 top-1 flex h-14 w-14 touch-none items-center justify-center rounded-xl bg-emerald-500 text-[#052e16] shadow-lg", !dragging && "transition-transform")}
        style={{ transform: `translateX(${offset}px)` }}
      >
        <ChevronsRight className="h-6 w-6" />
      </div>
    </div>
  );
}
