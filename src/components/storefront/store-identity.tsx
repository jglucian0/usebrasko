"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

export type StoreIdentity = {
  /** Loja no tema PASSPORT_TRAVEL: destinos, carimbos e vocabulário de viagem. Ausente de provedor = loja comum. */
  passport: boolean;
  /** Há balcão para retirada (loja com endereço físico). */
  pickup: boolean;
};

const NEUTRAL: StoreIdentity = { passport: false, pickup: true };

const Context = createContext<StoreIdentity>(NEUTRAL);

/** Identidade da loja para os componentes do cardápio, sacola e modal (reaproveitados por várias telas). */
export function StoreIdentityProvider({ passport, pickup, children }: StoreIdentity & { children: ReactNode }) {
  const value = useMemo(() => ({ passport, pickup }), [passport, pickup]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useStoreIdentity(): StoreIdentity {
  return useContext(Context);
}
