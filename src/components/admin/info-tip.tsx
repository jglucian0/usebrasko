"use client";

import { Info } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { tipPosition } from "@/lib/tip-position";
import { cn } from "@/lib/utils";

const WIDTH = 272;

/**
 * Ícone ⓘ discreto com explicação curta. Abre ao passar o mouse, ao focar (teclado) e ao tocar (celular);
 * Esc ou clique fora fecha. O balão é `fixed`, então não é cortado por tabelas com rolagem.
 */
export function InfoTip({ children, label = "Explicação", className }: { children: ReactNode; label?: string; className?: string }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const place = useCallback(() => {
    const a = button.current?.getBoundingClientRect();
    if (!a) return;
    const h = bubble.current?.offsetHeight ?? 90;
    const p = tipPosition(a, { width: window.innerWidth, height: window.innerHeight }, { width: WIDTH, height: h });
    setPos({ left: p.left, top: p.top });
  }, []);

  useEffect(() => {
    if (!open) return;
    place();
    const raf = requestAnimationFrame(place); // reposiciona com a altura real do texto
    const close = () => {
      setOpen(false);
      setPinned(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: PointerEvent) => {
      if (!button.current?.contains(e.target as Node)) close();
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open, place]);

  return (
    <span className={cn("relative inline-flex align-middle", className)}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-slate-400 transition hover:text-amber-600 focus-visible:text-amber-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => !pinned && setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => !pinned && setOpen(false)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setPinned((p) => !p);
          setOpen(true);
        }}
      >
        <Info className="h-3.5 w-3.5" aria-hidden />
      </button>
      {open ? (
        <span
          ref={bubble}
          id={id}
          role="tooltip"
          style={{ position: "fixed", left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: WIDTH, maxWidth: "calc(100vw - 16px)" }}
          className="pointer-events-none z-[100] rounded-xl border border-slate-200 bg-white p-3 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-slate-700 shadow-xl"
        >
          {children}
        </span>
      ) : null}
    </span>
  );
}
