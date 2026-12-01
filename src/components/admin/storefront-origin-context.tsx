"use client";

import { createContext, useContext, type ReactNode } from "react";

const StorefrontOriginContext = createContext<string | null>(null);

/** Endereço público do cardápio da loja (vindo do layout do painel). Sem provider = nulo (quem usa cai no endereço do navegador). */
export function StorefrontOriginProvider({ origin, children }: { origin: string | null; children: ReactNode }) {
  return <StorefrontOriginContext.Provider value={origin}>{children}</StorefrontOriginContext.Provider>;
}

export function useStorefrontOrigin(): string | null {
  return useContext(StorefrontOriginContext);
}
