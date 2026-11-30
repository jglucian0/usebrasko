"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { LoyaltyProgram } from "@/core/loyalty/program";

/** Marca mostrada no painel: a da plataforma (Brasko) ou a da própria loja (plano de marca própria). */
export type PanelBrand = {
  own: boolean;
  storeName: string;
  /** Cor da loja (cadastro), para o avatar do badge. */
  primaryColor?: string;
  /** Logo cadastrada da loja. */
  logoUrl?: string | null;
  /** Programa de fidelidade da loja (nome e ícone do item do menu); vem do cache, sem consulta extra. */
  loyalty?: LoyaltyProgram;
};

const PanelBrandContext = createContext<PanelBrand>({ own: false, storeName: "" });

export function PanelBrandProvider({ brand, children }: { brand: PanelBrand; children: ReactNode }) {
  return <PanelBrandContext.Provider value={brand}>{children}</PanelBrandContext.Provider>;
}

export function usePanelBrand(): PanelBrand {
  return useContext(PanelBrandContext);
}
