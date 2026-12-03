import type { HealthLevel } from "@/core/super-admin/health";

export const HEALTH_DOT: Record<HealthLevel, string> = { OK: "bg-emerald-400", WARN: "bg-amber-400", DOWN: "bg-red-500", OFF: "bg-slate-600" };
export const HEALTH_LABEL: Record<HealthLevel, string> = { OK: "Tudo certo", WARN: "Atenção", DOWN: "Com problema", OFF: "Não usa" };
