"use client";

import { Clock, Store } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { saveStoreSettings, type AdminStoreSettings } from "@/actions/admin";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { AdminRole } from "@/core/schemas/common";
import { heroPlaceholders } from "@/core/store/niche";
import { closesNextDay, type OpeningHours } from "@/core/store/opening-hours";
import { formatPhone } from "@/lib/utils";

import { FormField } from "./form-field";
import { ImageUpload } from "./image-upload";
import { centsToReais, reaisToCents } from "./money";
import { isFormDirty, StickySaveBar } from "./sticky-save-bar";
import { Toast, type ToastState } from "./toast";
import { useRunAction } from "./use-run-action";

const DAYS: { key: keyof OpeningHours; label: string }[] = [
  { key: "1", label: "Segunda-feira" },
  { key: "2", label: "Terça-feira" },
  { key: "3", label: "Quarta-feira" },
  { key: "4", label: "Quinta-feira" },
  { key: "5", label: "Sexta-feira" },
  { key: "6", label: "Sábado" },
  { key: "0", label: "Domingo" },
];

const inputCls = "border-slate-300 bg-white text-slate-900";
const cardCls = "space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm";

/**
 * Identidade da loja (nome, logo do cardápio e cor da marca). Ligada: cada loja da plataforma edita a própria.
 * O logo do PAINEL (menu lateral) é outro e se troca clicando na imagem da loja no menu.
 */
const ENABLE_WHITE_LABEL = true;

export function StoreSettingsForm({
  settings,
  role,
  niche,
}: {
  settings: AdminStoreSettings;
  role: AdminRole;
  niche?: string | null;
}) {
  const heroHints = heroPlaceholders(niche);
  const { run, isPending, error, setError } = useRunAction();
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);

  const saved = {
    name: settings.name,
    phone: formatPhone((settings.phoneWhatsapp ?? "").replace(/^55/, "")),
    address: settings.address ?? "",
    logoUrl: settings.logoUrl,
    instagram: settings.instagramHandle ? `@${settings.instagramHandle}` : "",
    heroBadge: settings.heroBadgeText ?? "",
    heroTitle: settings.heroTitle ?? "",
    heroSubtitle: settings.heroSubtitle ?? "",
    primaryColor: settings.primaryColor,
    minOrder: centsToReais(settings.minOrderCents),
    autoAccept: settings.autoAcceptOrders,
    etaMinutes: String(settings.estimatedDeliveryMinutes),
    hours: settings.openingHours,
  };

  const [name, setName] = useState(saved.name);
  const [phone, setPhone] = useState(saved.phone);
  const [address, setAddress] = useState(saved.address);
  const [logoUrl, setLogoUrl] = useState<string | null>(saved.logoUrl);
  const [instagram, setInstagram] = useState(saved.instagram);
  const [heroBadge, setHeroBadge] = useState(saved.heroBadge);
  const [heroTitle, setHeroTitle] = useState(saved.heroTitle);
  const [heroSubtitle, setHeroSubtitle] = useState(saved.heroSubtitle);
  const [primaryColor, setPrimaryColor] = useState(saved.primaryColor);
  const [minOrder, setMinOrder] = useState(saved.minOrder);
  const [autoAccept, setAutoAccept] = useState(saved.autoAccept);
  const [etaMinutes, setEtaMinutes] = useState(saved.etaMinutes);
  const [hours, setHours] = useState<OpeningHours>(saved.hours);

  const readOnly = role !== "OWNER";
  const isDirty = isFormDirty(
    { name, phone, address, logoUrl, instagram, heroBadge, heroTitle, heroSubtitle, primaryColor, minOrder, autoAccept, etaMinutes, hours },
    saved,
  );

  /* Fechar a aba/recarregar com alterações pendentes: o navegador pede confirmação. */
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  function discard() {
    setError(null);
    setName(saved.name);
    setPhone(saved.phone);
    setAddress(saved.address);
    setLogoUrl(saved.logoUrl);
    setInstagram(saved.instagram);
    setHeroBadge(saved.heroBadge);
    setHeroTitle(saved.heroTitle);
    setHeroSubtitle(saved.heroSubtitle);
    setPrimaryColor(saved.primaryColor);
    setMinOrder(saved.minOrder);
    setAutoAccept(saved.autoAccept);
    setEtaMinutes(saved.etaMinutes);
    setHours(saved.hours);
  }

  function updateDay(key: keyof OpeningHours, patch: Partial<OpeningHours[keyof OpeningHours]>) {
    setHours((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  }

  function fail(message: string) {
    setError(message);
    setToast({ kind: "error", message });
  }

  function handleSave() {
    const minOrderCents = reaisToCents(minOrder);
    if (minOrderCents === null) return fail("Pedido mínimo inválido (ex: 33,00).");

    const estimatedDeliveryMinutes = Number(etaMinutes);
    if (!Number.isInteger(estimatedDeliveryMinutes) || estimatedDeliveryMinutes < 5 || estimatedDeliveryMinutes > 240) {
      return fail("Tempo estimado deve ficar entre 5 e 240 minutos.");
    }

    for (const { key, label } of DAYS) {
      if (hours[key].enabled && (!hours[key].open || !hours[key].close)) {
        return fail(`Informe abertura e fechamento de ${label}.`);
      }
    }

    run(
      () =>
        saveStoreSettings({
          name,
          phoneWhatsapp: phone.trim() ? phone : null,
          address: address.trim() || null,
          logoUrl,
          instagramHandle: instagram.trim() || null,
          heroBadgeText: heroBadge.trim() || null,
          heroTitle: heroTitle.trim() || null,
          heroSubtitle: heroSubtitle.trim() || null,
          primaryColor,
          minOrderCents,
          autoAcceptOrders: autoAccept,
          estimatedDeliveryMinutes,
          openingHours: hours,
        }),
      () => setToast({ kind: "success", message: "Configurações salvas com sucesso." }),
    );
  }

  return (
    <div className="space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />
      {readOnly ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-700">
          Apenas o proprietário pode alterar as configurações abaixo.
        </p>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          handleSave();
        }}
        className="grid items-start gap-6 lg:grid-cols-12"
      >
        <fieldset disabled={readOnly || isPending} className="contents">
          <section className={`${cardCls} lg:col-span-5`}>
            <h2 className="flex items-center gap-2 font-bold text-slate-900">
              <Store className="h-5 w-5 text-slate-400" /> Dados da loja
            </h2>
            {ENABLE_WHITE_LABEL ? (
              <FormField label="Logo do cardápio" hint="Aparece no site e no cardápio do cliente. O logo do menu lateral do painel é outro: clique na imagem da loja no menu.">
                <ImageUpload value={logoUrl} onChange={setLogoUrl} folder="logo" />
              </FormField>
            ) : null}
            {ENABLE_WHITE_LABEL ? (
              <FormField label="Instagram" hint="Só o @ da loja. Opcional.">
                <Input className={inputCls} value={instagram} onChange={(e) => setInstagram(e.target.value)} maxLength={60} placeholder="@minhaloja" />
              </FormField>
            ) : null}
            {ENABLE_WHITE_LABEL ? (
              <FormField label="Selo do topo da vitrine" hint="Texto curto acima do título. Opcional.">
                <Input className={inputCls} value={heroBadge} onChange={(e) => setHeroBadge(e.target.value)} maxLength={60} placeholder={heroHints.badge} />
              </FormField>
            ) : null}
            {ENABLE_WHITE_LABEL ? (
              <FormField label="Título da vitrine" hint="Vazio = usa um título padrão com o nome da loja.">
                <Input className={inputCls} value={heroTitle} onChange={(e) => setHeroTitle(e.target.value)} maxLength={80} placeholder={heroHints.title} />
              </FormField>
            ) : null}
            {ENABLE_WHITE_LABEL ? (
              <FormField label="Subtítulo da vitrine" hint="Vazio = usa o texto padrão da loja.">
                <Input className={inputCls} value={heroSubtitle} onChange={(e) => setHeroSubtitle(e.target.value)} maxLength={200} placeholder={heroHints.subtitle} />
              </FormField>
            ) : null}
            {ENABLE_WHITE_LABEL ? (
              <FormField label="Nome da loja">
                <Input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
              </FormField>
            ) : null}
            <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <FormField label="WhatsApp oficial">
                <Input
                  className={inputCls}
                  value={phone}
                  onChange={(e) => setPhone(formatPhone(e.target.value))}
                  inputMode="tel"
                  placeholder="(44) 99833-3450"
                />
              </FormField>
              <FormField label="Pedido mínimo" prefix="R$">
                <Input
                  className={inputCls}
                  value={minOrder}
                  onChange={(e) => setMinOrder(e.target.value)}
                  inputMode="decimal"
                  placeholder="33,00"
                  required
                />
              </FormField>
              {ENABLE_WHITE_LABEL ? (
                <FormField label="Cor da marca">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="h-11 w-14 cursor-pointer rounded-xl border border-slate-300 bg-white p-1"
                      aria-label="Cor da marca"
                    />
                    <Input className={inputCls} value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} maxLength={7} />
                  </div>
                </FormField>
              ) : null}
            </div>
            <FormField label="Endereço físico">
              <Input
                className={inputCls}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                maxLength={200}
                placeholder="Av. São Paulo, 123 - Zona 07, Maringá - PR"
              />
            </FormField>

            <div className="space-y-4 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 p-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Aceitar pedidos automaticamente</p>
                  <p className="text-xs text-slate-500">Pedidos pagos entram direto em preparo.</p>
                </div>
                <Switch aria-label="Aceitar pedidos automaticamente" checked={autoAccept} onCheckedChange={setAutoAccept} />
              </div>
              <FormField label="Tempo estimado padrão" suffix="min">
                <Input
                  className={inputCls}
                  value={etaMinutes}
                  onChange={(e) => setEtaMinutes(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric"
                />
              </FormField>
            </div>
          </section>

          <section className={`${cardCls} lg:col-span-7`}>
            <div>
              <h2 className="flex items-center gap-2 font-bold text-slate-900">
                <Clock className="h-5 w-5 text-slate-400" /> Horários de funcionamento
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Para horários que passam da meia-noite, use fechamento menor que a abertura (ex: 18:00 às 00:30).
              </p>
            </div>
            <ul className="divide-y divide-slate-100">
              {DAYS.map(({ key, label }) => (
                <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="flex items-center gap-3">
                    <Switch
                      aria-label={`Aberto ${label}`}
                      checked={hours[key].enabled}
                      onCheckedChange={(enabled) => updateDay(key, { enabled })}
                    />
                    <span className="w-32 text-sm font-medium text-slate-800">{label}</span>
                  </div>
                  {hours[key].enabled ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <Input
                        type="time"
                        value={hours[key].open}
                        onChange={(e) => updateDay(key, { open: e.target.value })}
                        className={`${inputCls} w-28`}
                        aria-label={`Abertura ${label}`}
                        required
                      />
                      <span className="text-slate-500">às</span>
                      <Input
                        type="time"
                        value={hours[key].close}
                        onChange={(e) => updateDay(key, { close: e.target.value })}
                        className={`${inputCls} w-28`}
                        aria-label={`Fechamento ${label}`}
                        required
                      />
                      {closesNextDay(hours[key]) ? (
                        <span
                          title="Fecha na madrugada do dia seguinte"
                          className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700"
                        >
                          +1 dia
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-500">Fechado</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </fieldset>
      </form>

      {readOnly ? null : (
        <StickySaveBar
          isDirty={isDirty}
          isPending={isPending}
          error={error}
          onDiscard={discard}
          onSave={handleSave}
          message="Alterações não salvas em Loja & Horários"
        />
      )}
    </div>
  );
}
