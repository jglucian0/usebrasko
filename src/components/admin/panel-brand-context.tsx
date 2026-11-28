"use client";

import { createContext, useContext, type ReactNode } from "react";

/** Marca mostrada no painel: a da plataforma (Brasko) ou a da própria loja (plano de marca própria). */
export type PanelBrand = { own: boolean; storeName: string };

const PanelBrandContext = createContext<PanelBrand>({ own: true, storeName: "Passaporte Burguer" });

export function PanelBrandProvider({ brand, children }: { brand: PanelBrand; children: ReactNode }) {
  return <PanelBrandContext.Provider value={brand}>{children}</PanelBrandContext.Provider>;
}

export function usePanelBrand(): PanelBrand {
  return useContext(PanelBrandContext);
}
