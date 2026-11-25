"use client";

import { Calculator } from "lucide-react";
import { useState } from "react";

import { saveFiscalConfigAction, saveTaxSettingsAction } from "@/actions/banking-admin";
import { FormField } from "@/components/admin/form-field";
import { centsToReais, reaisToCents } from "@/components/admin/money";
import { Toast, type ToastState } from "@/components/admin/toast";
import { useRunAction } from "@/components/admin/use-run-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TAX_REGIMES, TAX_REGIME_LABELS, effectiveRateFromRbt12, isValidCsosn, type TaxRegime, type TaxSettings } from "@/core/tax/das";
import { formatCents } from "@/lib/utils";

const selectCls = "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500";
const inputCls = "border-slate-300 bg-white text-slate-900";
const cardCls = "space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm";

export type FiscalConfigProps = {
  provider: "NONE" | "MOCK" | "REST";
  environment: "HOMOLOGACAO" | "PRODUCAO";
  series: number;
  baseUrlHost: string | null;
  hasToken: boolean;
};

const bpsToText = (bps: number) => (bps / 100).toFixed(2).replace(".", ",");
const textToBps = (text: string): number | null => {
  const n = Number(text.trim().replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) : null;
};

export function TaxFiscalForm({
  tax,
  products,
  fiscal,
  configured,
  rtcMonthCents,
}: {
  tax: TaxSettings;
  products: { id: string; name: string }[];
  fiscal: FiscalConfigProps;
  configured: boolean;
  /** Receita bruta do mês, para mostrar o destaque de CBS/IBS. */
  rtcMonthCents: number;
}) {
  const { run, isPending, error, setError } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);

  const [regime, setRegime] = useState<TaxRegime>(tax.taxRegime);
  const [cnae, setCnae] = useState(tax.cnaePrincipal);
  const [rbt12, setRbt12] = useState(tax.rbt12Cents ? centsToReais(tax.rbt12Cents) : "");
  const [rate, setRate] = useState(bpsToText(tax.effectiveDasRateBps));
  const [rtc, setRtc] = useState(tax.enableRtcTransition);
  const [csosn, setCsosn] = useState(tax.csosnDefault);
  const [ncm, setNcm] = useState(tax.ncmDefault);
  const [mono, setMono] = useState(new Set(tax.monophasicProductIds));
  const [filter, setFilter] = useState("");

  const [provider, setProvider] = useState(fiscal.provider);
  const [environment, setEnvironment] = useState(fiscal.environment);
  const [series, setSeries] = useState(String(fiscal.series));
  const [baseUrl, setBaseUrl] = useState("");
  const [token, setToken] = useState("");

  function suggestRate() {
    const cents = rbt12.trim() ? reaisToCents(rbt12) : null;
    const bps = cents ? effectiveRateFromRbt12(cents) : null;
    if (bps === null) return setError("Informe uma RBT12 entre R$ 0,01 e R$ 4.800.000,00 (limite do Simples Nacional).");
    setError(null);
    setRate(bpsToText(bps));
  }

  function saveTax(event: React.FormEvent) {
    event.preventDefault();
    const bps = textToBps(rate);
    const rbt = rbt12.trim() ? reaisToCents(rbt12) : 0;
    if (bps === null) return setError("Alíquota efetiva inválida (0 a 100%).");
    if (rbt === null) return setError("RBT12 inválida.");
    if (!isValidCsosn(csosn)) return setError("CSOSN inválido.");
    if (!/^(\d{8})?$/.test(ncm)) return setError("O NCM tem 8 dígitos.");
    run(
      () =>
        saveTaxSettingsAction({
          taxRegime: regime,
          cnaePrincipal: cnae.trim(),
          rbt12Cents: rbt,
          effectiveDasRateBps: bps,
          enableRtcTransition: rtc,
          csosnDefault: csosn,
          ncmDefault: ncm,
          monophasicProductIds: [...mono],
        }),
      () => setToast({ kind: "success", message: "Parametrização tributária salva. Vale para os próximos lançamentos de pedido." }),
    );
  }

  function saveFiscal(event: React.FormEvent) {
    event.preventDefault();
    const n = Number(series);
    if (!Number.isInteger(n) || n < 1 || n > 999) return setError("Série inválida (1 a 999).");
    run(
      () => saveFiscalConfigAction({ provider, environment, series: n, baseUrl: baseUrl.trim() || undefined, token: token.trim() || undefined }),
      () => {
        setToken("");
        setBaseUrl("");
        setToast({ kind: "success", message: "Configuração fiscal salva." });
      },
    );
  }

  const shown = products.filter((p) => p.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const cbs = Math.round((rtcMonthCents * 90) / 10_000);
  const ibs = Math.round((rtcMonthCents * 10) / 10_000);

  return (
    <div className="space-y-5">
      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {error}
        </p>
      ) : null}

      <form onSubmit={saveTax} className={cardCls}>
        <div>
          <h3 className="text-base font-extrabold text-slate-900">Tributação sobre vendas</h3>
          <p className="text-sm text-slate-500">
            Define a provisão de imposto (conta 2.03) de cada pedido pago.{" "}
            {configured ? "" : "Enquanto você não salvar, vale a alíquota única do Plano de Contas."}
          </p>
        </div>

        <div className="grid items-start gap-3 sm:grid-cols-2">
          <FormField label="Regime tributário">
            <select className={selectCls} value={regime} onChange={(e) => setRegime(e.target.value as TaxRegime)}>
              {TAX_REGIMES.map((r) => (
                <option key={r} value={r}>
                  {TAX_REGIME_LABELS[r]}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="CNAE principal" hint="Ex.: 5611-2/01 (restaurantes e similares).">
            <Input value={cnae} maxLength={20} onChange={(e) => setCnae(e.target.value)} className={inputCls} />
          </FormField>
          <FormField label="RBT12 (receita dos últimos 12 meses)" prefix="R$" hint="Usada para sugerir a alíquota efetiva do Simples (Anexo I).">
            <Input inputMode="decimal" value={rbt12} onChange={(e) => setRbt12(e.target.value)} className={inputCls} />
          </FormField>
          <FormField
            label="Alíquota efetiva do DAS"
            suffix="%"
            hint={regime === "MEI" ? "MEI paga DAS fixo mensal: não há provisão por pedido." : "A do seu extrato do PGDAS-D. Pode sugerir pela RBT12."}
          >
            <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} disabled={regime === "MEI"} className={inputCls} />
          </FormField>
        </div>
        {regime === "SIMPLES_NACIONAL" ? (
          <Button type="button" variant="outline" className="h-9 px-3 text-xs" onClick={suggestRate}>
            <Calculator className="h-3.5 w-3.5" /> Sugerir alíquota pela RBT12
          </Button>
        ) : null}

        <div className="grid items-start gap-3 sm:grid-cols-2">
          <FormField label="CSOSN padrão" hint="102 = sem crédito; 500 = ST/monofásico.">
            <Input value={csosn} maxLength={3} onChange={(e) => setCsosn(e.target.value)} className={inputCls} />
          </FormField>
          <FormField label="NCM padrão (8 dígitos)" hint="Usado na NFC-e dos produtos sem NCM próprio.">
            <Input inputMode="numeric" value={ncm} maxLength={8} onChange={(e) => setNcm(e.target.value.replace(/\D/g, ""))} className={inputCls} />
          </FormField>
        </div>

        <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={rtc} onChange={(e) => setRtc(e.target.checked)} />
          <span>
            <strong>Destacar a transição IBS/CBS (Reforma Tributária)</strong>
            <span className="block text-slate-500">Alíquotas-teste de 2026: CBS 0,9% e IBS 0,1% sobre a receita. É informativo: não soma ao imposto provisionado.</span>
            {rtc ? (
              <span className="mt-1 block font-semibold text-slate-700">
                Neste mês (receita bruta {formatCents(rtcMonthCents)}): CBS {formatCents(cbs)} · IBS {formatCents(ibs)}
              </span>
            ) : null}
          </span>
        </label>

        <div className="space-y-2">
          <p className="text-sm font-bold text-slate-900">Produtos monofásicos / com substituição tributária</p>
          <p className="text-xs text-slate-500">Refrigerantes, cervejas e similares. A receita deles sai da base do DAS e vai na NFC-e com CSOSN 500.</p>
          <Input placeholder="Buscar produto..." value={filter} onChange={(e) => setFilter(e.target.value)} className={inputCls} />
          <ul className="max-h-60 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2">
            {shown.length === 0 ? <li className="p-2 text-sm text-slate-500">Nenhum produto.</li> : null}
            {shown.map((p) => (
              <li key={p.id}>
                <label className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={mono.has(p.id)}
                    onChange={(e) =>
                      setMono((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(p.id);
                        else next.delete(p.id);
                        return next;
                      })
                    }
                  />
                  {p.name}
                </label>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">{mono.size} selecionado(s).</p>
        </div>

        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Simplificação gerencial: a alíquota efetiva incide só sobre a receita tributada integralmente. O PGDAS-D real reduz apenas as parcelas de PIS/COFINS/ICMS de cada faixa. Confirme com seu contador.
        </p>
        <Button type="submit" disabled={isPending}>
          Salvar tributação
        </Button>
      </form>

      <form onSubmit={saveFiscal} className={cardCls}>
        <div>
          <h3 className="text-base font-extrabold text-slate-900">Emissão de NFC-e</h3>
          <p className="text-sm text-slate-500">O emissor (broker fiscal) cuida do certificado e da SEFAZ. O token fica cifrado no banco.</p>
        </div>
        <div className="grid items-start gap-3 sm:grid-cols-3">
          <FormField label="Emissor">
            <select className={selectCls} value={provider} onChange={(e) => setProvider(e.target.value as FiscalConfigProps["provider"])}>
              <option value="NONE">Desligado</option>
              <option value="MOCK">Simulado (teste, sem valor fiscal)</option>
              <option value="REST">Broker REST (Focus NFe e compatíveis)</option>
            </select>
          </FormField>
          <FormField label="Ambiente">
            <select className={selectCls} value={environment} onChange={(e) => setEnvironment(e.target.value as FiscalConfigProps["environment"])}>
              <option value="HOMOLOGACAO">Homologação (teste)</option>
              <option value="PRODUCAO">Produção</option>
            </select>
          </FormField>
          <FormField label="Série">
            <Input inputMode="numeric" value={series} onChange={(e) => setSeries(e.target.value.replace(/\D/g, ""))} className={inputCls} />
          </FormField>
        </div>
        {provider === "REST" ? (
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <FormField label="URL da API" hint={fiscal.baseUrlHost ? `Salva: ${fiscal.baseUrlHost}. Deixe vazio para manter.` : "Ex.: https://homologacao.focusnfe.com.br"}>
              <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://" className={inputCls} />
            </FormField>
            <FormField label="Token" hint={fiscal.hasToken ? "Já salvo (oculto). Deixe vazio para manter." : "Fornecido pelo emissor."}>
              <Input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} className={inputCls} />
            </FormField>
          </div>
        ) : null}
        {environment === "PRODUCAO" && provider !== "NONE" ? (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">Produção emite notas com valor fiscal real. Teste antes em homologação.</p>
        ) : null}
        <Button type="submit" disabled={isPending}>
          Salvar emissão fiscal
        </Button>
      </form>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
