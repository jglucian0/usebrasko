"use client";

import type { CSSProperties } from "react";

type SliderProps = {
  id: string;
  label: string;
  display: string;
  value: number;
  min: number;
  max: number;
  step: number;
  shortcuts: readonly { value: number; label: string }[];
  onChange: (value: number) => void;
};

/** Controle em pílula: valor em destaque, trilha preenchida até a posição e quatro atalhos para tocar. */
export function Slider({ id, label, display, value, min, max, step, shortcuts, onChange }: SliderProps) {
  const fill = { "--fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-zinc-600">
        {label}
      </label>
      <p className="mt-3 inline-block rounded-full bg-bk-dark px-5 py-2 text-2xl font-extrabold tracking-tight text-white">{display}</p>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={display} onChange={(e) => onChange(Number(e.target.value))} style={fill} className="brasko-range mt-3" />
      <div role="group" aria-label={`Atalhos: ${label}`} className="mt-1 grid grid-cols-4 gap-2">
        {shortcuts.map((shortcut) => (
          <button key={shortcut.value} type="button" aria-pressed={shortcut.value === value} onClick={() => onChange(shortcut.value)} className={`min-h-11 rounded-full border text-xs font-bold transition-colors sm:text-sm ${shortcut.value === value ? "border-bk-accent bg-orange-50 text-orange-800" : "border-zinc-200 text-zinc-600 hover:border-zinc-400"}`}>
            {shortcut.label}
          </button>
        ))}
      </div>
    </div>
  );
}
