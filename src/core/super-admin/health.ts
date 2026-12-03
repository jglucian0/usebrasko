/**
 * Saúde de uma loja, em semáforo. Regra PURA: recebe o que o banco sabe e os alertas abertos.
 * OK = funcionando · WARN = merece olhar · DOWN = parado agora · OFF = não usa (não conta no semáforo).
 */
import { PRINT_SILENT_MS } from "./alerts";

export type HealthLevel = "OK" | "WARN" | "DOWN" | "OFF";

export type HealthItem = { id: "whatsapp" | "payments" | "saipos" | "printing" | "failures" | "orders"; label: string; level: HealthLevel; detail: string };

export type FailureCounts = { saipos: number; payments: number; messages: number; unanswered: number; prints: number };

export type StoreSignals = {
  suspended: boolean;
  openNow: boolean;
  whatsapp: { source: "TENANT" | "PLATFORM_ENV" | "NONE"; subscribeError: string | null; tokenRefused: boolean };
  payments: { source: "STORE" | "ENV" | "NONE"; webhookStatus: string | null; webhookRefused: boolean };
  saipos: { configured: boolean; webhookRefused: boolean };
  printing: { enabled: boolean; lastSeenAt: Date | null; stuck: boolean };
  failures: FailureCounts;
  lastOrderAt: Date | null;
};

export type StoreHealth = { level: HealthLevel; items: HealthItem[] };

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

function whatsappItem({ whatsapp }: StoreSignals): HealthItem {
  const item = (level: HealthLevel, detail: string): HealthItem => ({ id: "whatsapp", label: "WhatsApp", level, detail });
  if (whatsapp.source === "NONE") return item("OFF", "Sem número conectado");
  if (whatsapp.tokenRefused) return item("DOWN", "A Meta recusou o token: nada é enviado");
  if (whatsapp.subscribeError) return item("WARN", "Número conectado, mas a inscrição na conta falhou (mensagens podem não chegar)");
  return item("OK", whatsapp.source === "PLATFORM_ENV" ? "Número do servidor" : "Número próprio");
}

function paymentsItem({ payments }: StoreSignals): HealthItem {
  const item = (level: HealthLevel, detail: string): HealthItem => ({ id: "payments", label: "Pagamento online", level, detail });
  if (payments.source === "NONE") return item("OFF", "Sem conta Asaas");
  if (payments.webhookRefused) return item("DOWN", "Aviso de pagamento recusado: pedidos podem ficar sem baixa");
  if (payments.source === "ENV") return item("OK", "Conta do servidor");
  if (payments.webhookStatus === "REGISTERED" || payments.webhookStatus === "MANUAL") return item("OK", "Conta própria ligada");
  return item("WARN", "Conexão incompleta: a loja não cobra online");
}

function saiposItem({ saipos, failures }: StoreSignals): HealthItem {
  const item = (level: HealthLevel, detail: string): HealthItem => ({ id: "saipos", label: "Saipos", level, detail });
  if (!saipos.configured) return item("OFF", "Não conectado");
  if (saipos.webhookRefused) return item("DOWN", "Aviso de status recusado: confira o segredo cadastrado na Saipos");
  if (failures.saipos > 0) return item("WARN", `${failures.saipos} pedido(s) não chegaram em 24 h`);
  return item("OK", "Conectado");
}

function printingItem({ printing, failures, openNow }: StoreSignals, now: Date): HealthItem {
  const item = (level: HealthLevel, detail: string): HealthItem => ({ id: "printing", label: "Impressão", level, detail });
  if (!printing.enabled || !printing.lastSeenAt) return item("OFF", "Sem computador de impressão");
  if (printing.stuck) return item("DOWN", "Comandas paradas na fila");
  const silent = now.getTime() - printing.lastSeenAt.getTime() > PRINT_SILENT_MS;
  if (silent && openNow) return item("DOWN", `Computador sem resposta desde ${when.format(printing.lastSeenAt)}`);
  if (failures.prints > 0) return item("WARN", `${failures.prints} comanda(s) falharam em 24 h`);
  return item("OK", silent ? `Desligado (loja fechada); visto em ${when.format(printing.lastSeenAt)}` : "Computador respondendo");
}

function failuresItem({ failures }: StoreSignals): HealthItem {
  const parts = [
    failures.payments > 0 ? `${failures.payments} cobrança(s)` : null,
    failures.messages > 0 ? `${failures.messages} mensagem(ns) recusada(s)` : null,
    failures.unanswered > 0 ? `${failures.unanswered} cliente(s) sem resposta` : null,
  ].filter(Boolean);
  return { id: "failures", label: "Falhas em 24 h", level: parts.length > 0 ? "WARN" : "OK", detail: parts.join(", ") || "Nenhuma" };
}

export function evaluateStoreHealth(signals: StoreSignals, now: Date = new Date()): StoreHealth {
  const items: HealthItem[] = [
    whatsappItem(signals),
    paymentsItem(signals),
    saiposItem(signals),
    printingItem(signals, now),
    failuresItem(signals),
    { id: "orders", label: "Último pedido", level: "OFF", detail: signals.lastOrderAt ? when.format(signals.lastOrderAt) : "Nenhum ainda" },
  ];
  /* Loja suspensa está parada de propósito: não entra no semáforo. */
  if (signals.suspended) return { level: "OFF", items };
  const levels = items.map((i) => i.level);
  return { level: levels.includes("DOWN") ? "DOWN" : levels.includes("WARN") ? "WARN" : "OK", items };
}
