"use client";

import { createContext, useContext, type ReactNode } from "react";

/** Dados do usuário logado que o menu mostra (vêm do token de sessão: sem consulta ao banco). */
export type AdminProfile = { avatarUrl: string | null };

const AdminProfileContext = createContext<AdminProfile>({ avatarUrl: null });

export function AdminProfileProvider({ profile, children }: { profile: AdminProfile; children: ReactNode }) {
  return <AdminProfileContext.Provider value={profile}>{children}</AdminProfileContext.Provider>;
}

export function useAdminProfile(): AdminProfile {
  return useContext(AdminProfileContext);
}
