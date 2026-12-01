import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { CRON_WINDOWS, isWithinBrtWindow } from "./business-hours";
import { CRON_JOBS } from "./jobs";

/** wrangler.jsonc: remove comentários de linha e vírgulas finais para o JSON.parse. */
function readWranglerCrons(): string[] {
  const raw = readFileSync(path.resolve(__dirname, "../../../wrangler.jsonc"), "utf8");
  const json = raw.replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(json).triggers.crons as string[];
}

/** Campo "hora" (UTC) do cron → conjunto de horas, ex.: "20-23,0-4" → {20..23,0..4}. */
function utcHours(cron: string): number[] {
  const field = cron.split(" ")[1];
  if (field === "*") return Array.from({ length: 24 }, (_, h) => h);
  return field.split(",").flatMap((part) => {
    const [a, b] = part.split("-").map(Number);
    return b === undefined ? [a] : Array.from({ length: b - a + 1 }, (_, i) => a + i);
  });
}

const brtHours = (cron: string) => utcHours(cron).map((h) => (h - 3 + 24) % 24);
const cronOf = (route: string) => Object.entries(CRON_JOBS).find(([, paths]) => paths.includes(route))?.[0] as string;

describe("cron triggers (wrangler.jsonc) × CRON_JOBS", () => {
  const crons = readWranglerCrons();

  it("todo trigger tem job no worker e todo job tem trigger (chave igual, senão o cron não faz nada)", () => {
    expect([...crons].sort()).toEqual(Object.keys(CRON_JOBS).sort());
  });

  it.each([
    ["/api/health", CRON_WINDOWS.health],
    ["/api/cron/saipos-retry", CRON_WINDOWS.saiposRetry],
    ["/api/cron/whatsapp-followups", CRON_WINDOWS.whatsappFollowups],
  ])("%s: o trigger cobre a janela fixa de segurança (plano B da trava)", (route, window) => {
    const hours = new Set(brtHours(cronOf(route)));
    for (let h = 0; h < 24; h++) {
      if (isWithinBrtWindow(new Date(Date.UTC(2026, 10, 21, h + 3, 30)), window)) {
        expect(hours.has(h), `${route} não dispara às ${h}h BRT`).toBe(true);
      }
    }
  });

  it.each(["/api/health", "/api/cron/saipos-retry", "/api/cron/whatsapp-followups"])(
    "%s: nunca dispara na madrugada 03:00–05:59 BRT (nem Worker, nem Neon)",
    (route) => {
      for (const h of brtHours(cronOf(route))) {
        expect(h >= 3 && h < 6, `${route} dispara às ${h}h BRT`).toBe(false);
      }
    },
  );

  it.each(["/api/health", "/api/cron/saipos-retry", "/api/cron/whatsapp-followups"])(
    "%s: cobre uma loja que abre às 09:00 e outra que fecha às 02:00 (o horário é de cada lojista)",
    (route) => {
      const hours = new Set(brtHours(cronOf(route)));
      for (const h of [6, 7, 8, 9, 10, 12, 15, 18, 21, 23, 0, 1, 2]) {
        expect(hours.has(h), `${route} não dispara às ${h}h BRT`).toBe(true);
      }
    },
  );
});
