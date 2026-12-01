"use client";

import { Check, Copy, Download, Link2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useStorefrontOrigin } from "./storefront-origin-context";
import { buildCampaignLink, CAMPAIGN_SOURCES, slugify } from "@/lib/campaign-link";

import { FormField } from "./form-field";

export type CampaignCoupon = { code: string; label: string };

const selectCls = "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900";

/**
 * Gerador de links de campanha: escolhe onde o link vai ser divulgado, dá nome à campanha e (opcional) escolhe um cupom
 * que se aplica sozinho no checkout. Gera o link com UTM e o QR Code. As vendas aparecem em "Origem & Produtos".
 */
export function CampaignLinks({ coupons }: { coupons: CampaignCoupon[] }) {
  const [origin, setOrigin] = useState("");
  const [sourceId, setSourceId] = useState(CAMPAIGN_SOURCES[0].id);
  const [campaign, setCampaign] = useState("");
  const [content, setContent] = useState("");
  const [coupon, setCoupon] = useState("");
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);

  // Endereço público do cardápio da loja (no painel único o endereço do navegador é o da plataforma, não o da loja).
  const storefront = useStorefrontOrigin();
  useEffect(() => setOrigin(storefront ?? window.location.origin), [storefront]);

  const source = CAMPAIGN_SOURCES.find((s) => s.id === sourceId) ?? CAMPAIGN_SOURCES[0];
  const link = useMemo(() => {
    if (!origin) return "";
    try {
      return buildCampaignLink({
        baseUrl: `${origin}/`,
        source: source.source,
        medium: source.medium,
        campaign,
        content,
        coupon,
      });
    } catch {
      return "";
    }
  }, [origin, source, campaign, content, coupon]);

  useEffect(() => {
    if (!link) return;
    let cancelled = false;
    QRCode.toDataURL(link, { width: 720, margin: 2, errorCorrectionLevel: "M" })
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => {
        if (!cancelled) setQr(null);
      });
    return () => {
      cancelled = true;
    };
  }, [link]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* sem permissão da área de transferência: o link continua visível para copiar à mão */
    }
  }

  const fileName = `qr-${slugify(campaign) || source.id}.png`;

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div>
        <h2 className="flex items-center gap-2 font-bold text-slate-900">
          <Link2 className="h-5 w-5 text-slate-400" /> Links e QR Code de campanha
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Crie um link por lugar de divulgação. As vendas de cada um aparecem em <b>Origem &amp; Produtos</b>. Com um cupom
          escolhido, ele já entra aplicado no checkout de quem chegar pelo link ou pelo QR Code.
        </p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_auto]">
        <div className="space-y-4">
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <FormField label="Onde vai divulgar">
              <select className={selectCls} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
                {CAMPAIGN_SOURCES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Nome da campanha" hint='Ex.: "Burger do mês". Vira "burger-do-mes" no relatório.'>
              <Input
                className="border-slate-300 bg-white text-slate-900"
                value={campaign}
                onChange={(e) => setCampaign(e.target.value)}
                maxLength={60}
                placeholder="promo-dia-dos-pais"
              />
            </FormField>
            <FormField label="Variação (opcional)" hint="Para comparar dois anúncios ou panfletos da mesma campanha.">
              <Input
                className="border-slate-300 bg-white text-slate-900"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={60}
                placeholder="video-1"
              />
            </FormField>
            <FormField label="Cupom automático (opcional)" hint="Só cupons ativos para qualquer cliente.">
              <select className={selectCls} value={coupon} onChange={(e) => setCoupon(e.target.value)}>
                <option value="">Sem cupom</option>
                {coupons.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">Link pronto</p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                readOnly
                value={link}
                onFocus={(e) => e.currentTarget.select()}
                className="h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 font-mono text-xs text-slate-700"
                aria-label="Link da campanha"
              />
              <Button onClick={copy} disabled={!link} variant="outline" className="border-slate-200 text-slate-700">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copiado" : "Copiar"}
              </Button>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center gap-3">
          <div className="flex h-44 w-44 items-center justify-center rounded-xl border border-slate-200 bg-white p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr ? <img src={qr} alt="QR Code do link da campanha" className="h-full w-full" /> : null}
          </div>
          {qr ? (
            <a
              href={qr}
              download={fileName}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" /> Baixar QR (PNG)
            </a>
          ) : null}
        </div>
      </div>
    </section>
  );
}
