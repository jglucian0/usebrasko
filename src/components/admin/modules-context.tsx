"use client";

import { createContext, useContext, type ReactNode } from "react";

import { ALL_MODULES, type StoreModules } from "@/core/store/modules";

const ModulesContext = createContext<StoreModules>(ALL_MODULES);

/** Módulos ligados da loja, vindos do layout do painel. Sem provider (ex.: login) = tudo visível. */
export function ModulesProvider({ modules, children }: { modules: StoreModules; children: ReactNode }) {
  return <ModulesContext.Provider value={modules}>{children}</ModulesContext.Provider>;
}

export function useModules(): StoreModules {
  return useContext(ModulesContext);
}
