/** Pedido de implantação vindo do site institucional: validação, mensagem do WhatsApp e e-mail. Regra pura. */
import { z } from "zod";

import { simulationLines, simulationSchema } from "./lead-context";

export const LEAD_SEGMENTS = ["Hamburgueria", "Cafeteria", "Pizzaria", "Açaí", "Restaurante", "Outro"] as const;

/** Qualificação opcional: de onde o interessado está vindo. */
export const LEAD_CURRENT_SYSTEMS = ["Nenhum ainda", "Só aplicativos de delivery", "Brendi", "InstaDelivery", "Goomer", "Cardápio Web", "Outro sistema"] as const;

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

export const leadSchema = z.object({
  name: z.string().transform(oneLine).pipe(z.string().min(2, "Informe seu nome.").max(80, "Nome muito longo.")),
  business: z.string().transform(oneLine).pipe(z.string().min(2, "Informe o nome do estabelecimento.").max(100, "Nome muito longo.")),
  whatsapp: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().regex(/^(55)?[1-9]{2}9\d{8}$/, "Informe um WhatsApp com DDD.")),
  segment: z.enum(LEAD_SEGMENTS, { message: "Escolha o segmento." }),
  currentSystem: z
    .union([z.enum(LEAD_CURRENT_SYSTEMS), z.literal("").transform(() => undefined)], { message: "Escolha o sistema atual na lista." })
    .optional(),
  /** Diagnóstico trazido do simulador; inválido é descartado sem recusar o pedido. */
  simulation: simulationSchema.optional().catch(undefined),
});

/** Captura rápida do modal: só a loja e o WhatsApp; o resto o especialista pergunta na conversa. */
export const quickLeadSchema = leadSchema.pick({ business: true, whatsapp: true, simulation: true }).extend({ quick: z.literal(true) });

type FullLead = z.infer<typeof leadSchema>;

export type Lead = Pick<FullLead, "business" | "whatsapp" | "simulation"> & Partial<Pick<FullLead, "name" | "segment" | "currentSystem">>;

/** Número comercial só com dígitos, com DDI; nulo quando não configurado ou inválido. */
export function normalizeSalesWhatsApp(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  return digits.length <= 11 ? `55${digits}` : digits;
}

export function whatsAppUrl(number: string, message: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

export function leadMessage(lead: Pick<Lead, "name" | "business" | "segment" | "simulation">): string {
  const who = lead.name ? `Sou ${lead.name}, do estabelecimento ${lead.business}` : `Meu estabelecimento é ${lead.business}`;
  const intro = `Olá, Brasko! ${who}${lead.segment ? ` (${lead.segment})` : ""}. Quero implantar a Brasko.`;
  return [intro, ...(lead.simulation ? simulationLines(lead.simulation) : [])].join("\n");
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function buildLeadEmail(lead: Lead): { subject: string; text: string; html: string } {
  const lines = [...(lead.name ? [`Nome: ${lead.name}`] : []), `Estabelecimento: ${lead.business}`, ...(lead.segment ? [`Segmento: ${lead.segment}`] : []), `WhatsApp: ${lead.whatsapp}`];
  if (lead.currentSystem) lines.push(`Sistema atual: ${lead.currentSystem}`);
  if (lead.simulation) lines.push(...simulationLines(lead.simulation));
  return {
    subject: `Brasko: novo pedido de implantação (${lead.segment ?? "contato rápido"})`,
    text: lines.join("\n"),
    html: `<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>`,
  };
}
