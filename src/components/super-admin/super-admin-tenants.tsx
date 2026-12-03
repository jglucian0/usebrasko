"use client";

import { Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

import { createTenantAction, deleteTenantAction, setTenantSuspensionAction, updateTenantAction } from "@/actions/super-admin";
import { loyaltyIconComponent } from "@/components/admin/loyalty-icon";
import { LOYALTY_ICONS, LOYALTY_MODES, LOYALTY_MODE_LABELS, isTravelTheme, type LoyaltyIcon, type LoyaltyMode } from "@/core/loyalty/program";
import { CUSTOMER_PORTAL_THEMES, CUSTOMER_PORTAL_THEME_LABELS, type CustomerPortalTheme } from "@/core/customer/portal";
import { activeModuleNames, loyaltySummary, tenantAddress } from "@/core/super-admin/display";
import { NICHES, NICHE_LABELS, type Niche } from "@/core/store/niche";
import type { HealthLevel } from "@/core/super-admin/health";
import type { TenantOverview } from "@/infra/super-admin/tenants";

import { HEALTH_DOT, HEALTH_LABEL } from "./health-dot";
import { TenantUrlsPanel } from "./tenant-urls-panel";

type Platform = { baseDomain: string | null; panelHost: string | null };

const field =
  "h-10 w-full rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-white placeholder:text-slate-500 focus:border-[#FF5A1F] focus:outline-none focus:ring-1 focus:ring-[#FF5A1F]";

type Draft = {
  name: string;
  slug: string;
  host: string;
  primaryColor: string;
  backgroundColor: string;
  niche: Niche;
  assistantName: string;
  loyaltyProgramName: string;
  loyaltyUnitLabel: string;
  loyaltyMode: LoyaltyMode;
  loyaltyIcon: LoyaltyIcon;
  customerPortalTheme: CustomerPortalTheme;
  enableStampsCollection: boolean;
  moduleDineIn: boolean;
  moduleMarketing: boolean;
  moduleErpFinance: boolean;
  seoTitle: string;
  seoDescription: string;
  seoImageUrl: string;
  seoHidden: boolean;
  ownerName: string;
  ownerEmail: string;
  ownerPassword: string;
};

const NEW_DRAFT: Draft = {
  name: "",
  slug: "",
  host: "",
  primaryColor: "#FF5A1F",
  backgroundColor: "",
  niche: "HAMBURGUERIA",
  assistantName: "Malu",
  loyaltyProgramName: "Pontos",
  loyaltyUnitLabel: "pontos",
  loyaltyMode: "CASHBACK",
  loyaltyIcon: "coins",
  customerPortalTheme: "STANDARD",
  enableStampsCollection: false,
  moduleDineIn: false,
  moduleMarketing: false,
  moduleErpFinance: false,
  seoTitle: "",
  seoDescription: "",
  seoImageUrl: "",
  seoHidden: false,
  ownerName: "",
  ownerEmail: "",
  ownerPassword: "",
};

function draftFrom(t: TenantOverview): Draft {
  return {
    ...NEW_DRAFT,
    name: t.name,
    slug: t.slug,
    host: t.host ?? "",
    primaryColor: t.primaryColor,
    backgroundColor: t.backgroundColor ?? "",
    niche: t.niche,
    loyaltyProgramName: t.loyalty.name,
    loyaltyUnitLabel: t.loyalty.unitLabel,
    loyaltyMode: t.loyalty.mode,
    loyaltyIcon: t.loyalty.icon,
    customerPortalTheme: t.customerPortal.theme,
    enableStampsCollection: t.customerPortal.enableStampsCollection,
    moduleDineIn: t.modules.dineIn,
    moduleMarketing: t.modules.marketing,
    moduleErpFinance: t.modules.erpFinance,
    seoTitle: t.seo.title ?? "",
    seoDescription: t.seo.description ?? "",
    seoImageUrl: t.seo.ogImageUrl ?? "",
    seoHidden: t.seo.hidden,
  };
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-semibold text-slate-300">{label}</span>
      {children}
      {hint && !error ? <span className="block text-[11px] text-slate-500">{hint}</span> : null}
      {error ? <span className="block text-[11px] font-medium text-red-300">{error}</span> : null}
    </label>
  );
}

function Check({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/10 bg-white/5 p-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#FF5A1F]" />
      <span>
        <span className="block text-sm font-semibold text-white">{label}</span>
        <span className="block text-xs text-slate-400">{hint}</span>
      </span>
    </label>
  );
}

function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <input className={field} inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="Código do autenticador" aria-label="Código do autenticador" value={value} onChange={(e) => onChange(e.target.value)} />;
}

/** Suspender ou reativar (manual). O cardápio continua no ar e aparece como loja fechada. */
function SuspensionSection({ tenant, onDone }: { tenant: TenantOverview; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (tenant.isPlatformDefault) return null;
  const suspend = !tenant.suspended;

  const apply = () => {
    setError(null);
    startTransition(async () => {
      const result = await setTenantSuspensionAction({ tenantId: tenant.id, suspend, reason, totpCode: code });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onDone();
    });
  };

  return (
    <section data-testid="suspend-tenant" className="space-y-3 rounded-lg border border-amber-400/30 bg-amber-500/5 p-3">
      <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">{suspend ? "Suspender loja" : "Loja suspensa"}</h3>
      <p className="text-sm text-amber-100">
        {suspend
          ? "O cardápio continua visível como loja fechada. Nenhum pedido novo, e a assistente e os envios automáticos param. Pagamentos em andamento continuam sendo baixados."
          : `Motivo registrado: ${tenant.suspensionReason ?? "não informado"}.`}
      </p>
      {suspend ? <input className={field} maxLength={200} placeholder="Motivo (ex.: mensalidade em atraso)" aria-label="Motivo da suspensão" value={reason} onChange={(e) => setReason(e.target.value)} /> : null}
      <CodeInput value={code} onChange={setCode} />
      {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
      <button type="button" onClick={apply} disabled={pending || (suspend && reason.trim().length < 3)} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-amber-400/50 text-sm font-extrabold text-amber-100 hover:bg-amber-500/10 disabled:opacity-40">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {suspend ? "Suspender" : "Reativar loja"}
      </button>
    </section>
  );
}

/** Zona de perigo: excluir a loja (irreversível). Pede o slug e, havendo pedidos, uma confirmação extra. */
function DeleteSection({ tenant, onDeleted }: { tenant: TenantOverview; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [confirmSlug, setConfirmSlug] = useState("");
  const [includeOrders, setIncludeOrders] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const slugOk = confirmSlug.trim().toLowerCase() === tenant.slug;
  const ordersOk = tenant.orderCount === 0 || includeOrders;

  if (tenant.isPlatformDefault) {
    return (
      <section className="rounded-lg border border-white/10 bg-white/5 p-3 text-xs text-slate-400">
        Esta é a loja padrão da plataforma e não pode ser excluída.
      </section>
    );
  }

  const remove = () => {
    setError(null);
    startTransition(async () => {
      const result = await deleteTenantAction({ tenantId: tenant.id, confirmSlug, includeOrders, totpCode: code });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onDeleted();
    });
  };

  return (
    <section data-testid="delete-tenant" className="space-y-3 rounded-lg border border-red-400/30 bg-red-500/5 p-3">
      <h3 className="text-xs font-bold uppercase tracking-wider text-red-300">Zona de perigo</h3>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-red-400/40 px-3 text-sm font-semibold text-red-200 hover:bg-red-500/10"
        >
          <Trash2 className="h-4 w-4" /> Excluir loja
        </button>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-red-100">
            Excluir <strong>{tenant.name}</strong> apaga, sem volta, o cardápio, os clientes, o financeiro e os acessos dela. As fotos no armazenamento não são removidas.
          </p>
          {tenant.orderCount > 0 ? (
            <label className="flex cursor-pointer items-start gap-2 text-sm text-red-100">
              <input type="checkbox" checked={includeOrders} onChange={(e) => setIncludeOrders(e.target.checked)} className="mt-0.5 h-4 w-4 accent-red-500" />
              <span>
                Esta loja tem <strong>{tenant.orderCount} pedido(s)</strong>. Entendo que o histórico de pedidos e pagamentos também será apagado.
              </span>
            </label>
          ) : null}
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-red-200">
              Digite <code className="rounded bg-black/30 px-1">{tenant.slug}</code> para confirmar
            </span>
            <input className={field} value={confirmSlug} onChange={(e) => setConfirmSlug(e.target.value)} autoComplete="off" />
          </label>
          <CodeInput value={code} onChange={setCode} />
          {error ? (
            <p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 p-2 text-sm text-red-200">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={remove}
              disabled={pending || !slugOk || !ordersOk}
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 text-sm font-extrabold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Excluir definitivamente
            </button>
            <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg border border-white/10 px-3 text-sm font-semibold text-slate-200 hover:bg-white/10">
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Formulário compartilhado: criar (com proprietário) e editar (com troca opcional de senha). */
function TenantDrawer({ editing, onClose, platform }: { editing: TenantOverview | null; onClose: () => void; platform: Platform }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(editing ? draftFrom(editing) : NEW_DRAFT);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, startTransition] = useTransition();
  const [ownerCode, setOwnerCode] = useState("");
  /* Depois de criar, mostra os endereços prontos em vez de fechar. */
  const [created, setCreated] = useState<{ slug: string; host: string | null } | null>(null);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const err = (key: string) => errors[key]?.[0];
  const planeAllowed = isTravelTheme(draft.loyaltyProgramName);

  const submit = () => {
    setError(null);
    setErrors({});
    startTransition(async () => {
      const loyalty = {
        loyaltyProgramName: draft.loyaltyProgramName,
        loyaltyUnitLabel: draft.loyaltyUnitLabel,
        loyaltyMode: draft.loyaltyMode,
        loyaltyIcon: draft.loyaltyIcon,
        customerPortalTheme: draft.customerPortalTheme,
        enableStampsCollection: draft.customerPortalTheme === "PASSPORT_TRAVEL" && draft.enableStampsCollection,
        moduleDineIn: draft.moduleDineIn,
        moduleMarketing: draft.moduleMarketing,
        moduleErpFinance: draft.moduleErpFinance,
      };
      const result = editing
        ? await updateTenantAction({
            tenantId: editing.id,
            name: draft.name,
            host: draft.host,
            primaryColor: draft.primaryColor,
            backgroundColor: draft.backgroundColor,
            niche: draft.niche,
            newOwnerPassword: draft.ownerPassword,
            totpCode: ownerCode,
            seoTitle: draft.seoTitle,
            seoDescription: draft.seoDescription,
            seoImageUrl: draft.seoImageUrl,
            seoHidden: draft.seoHidden,
            ...loyalty,
          })
        : await createTenantAction({
            name: draft.name,
            slug: draft.slug,
            host: draft.host,
            primaryColor: draft.primaryColor,
            backgroundColor: draft.backgroundColor,
            niche: draft.niche,
            assistantName: draft.assistantName,
            ownerName: draft.ownerName,
            ownerEmail: draft.ownerEmail,
            ownerPassword: draft.ownerPassword,
            ...loyalty,
          });
      if (!result.ok) {
        setError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }
      router.refresh();
      if (editing) onClose();
      else setCreated({ slug: draft.slug, host: draft.host.trim() ? draft.host.trim().toLowerCase() : null });
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" aria-label="Fechar" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-lg flex-col border-l border-white/10 bg-[#1B1F24] text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <h2 className="text-lg font-bold">{editing ? `Editar ${editing.name}` : "Nova loja"}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>

        {created ? (
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
            <p className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-3 text-sm text-emerald-100">
              Loja criada. Envie ao proprietário o e-mail e a senha definidos; o painel já abre com o roteiro de ativação.
            </p>
            <TenantUrlsPanel slug={created.slug} host={created.host} baseDomain={platform.baseDomain} panelHost={platform.panelHost} />
            <button type="button" onClick={onClose} className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#FF5A1F] font-extrabold text-white hover:bg-[#E04812]">
              Concluir
            </button>
          </div>
        ) : (
        <>
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {editing ? <TenantUrlsPanel slug={editing.slug} host={editing.host} baseDomain={platform.baseDomain} panelHost={platform.panelHost} /> : null}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Loja</h3>
            <Field label="Nome" error={err("name")}>
              <input className={field} value={draft.name} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Slug" error={err("slug")} hint={editing ? "Não muda depois de criada." : "Ex.: burger-ze → burger-ze.seudominio"}>
                <input className={field} value={draft.slug} disabled={!!editing} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
              </Field>
              <Field label="Cor do cardápio" error={err("primaryColor")}>
                <div className="flex gap-2">
                  <input type="color" aria-label="Escolher cor" value={/^#[0-9a-fA-F]{6}$/.test(draft.primaryColor) ? draft.primaryColor : "#FF5A1F"} onChange={(e) => set("primaryColor", e.target.value)} className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-white/10 bg-transparent" />
                  <input className={field} value={draft.primaryColor} onChange={(e) => set("primaryColor", e.target.value)} />
                </div>
              </Field>
            </div>
            <Field
              label="Cor de fundo da vitrine"
              error={err("backgroundColor")}
              hint="Opcional. Cor clara (creme, off-white) deixa o topo do cardápio claro, com textos escuros. Vazio = fundo escuro."
            >
              <div className="flex gap-2">
                <input
                  type="color"
                  aria-label="Escolher cor de fundo"
                  value={/^#[0-9a-fA-F]{6}$/.test(draft.backgroundColor) ? draft.backgroundColor : "#FAF6F0"}
                  onChange={(e) => set("backgroundColor", e.target.value)}
                  className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-white/10 bg-transparent"
                />
                <input className={field} value={draft.backgroundColor} placeholder="Ex.: #FAF6F0" onChange={(e) => set("backgroundColor", e.target.value)} />
              </div>
            </Field>
            <Field label="Tipo de negócio" error={err("niche")} hint="Ajusta o vocabulário dos textos padrão do bot (ex.: chapa quente x forno aceso).">
              <select className={field} value={draft.niche} onChange={(e) => set("niche", e.target.value as Niche)}>
                {NICHES.map((n) => (
                  <option key={n} value={n} className="text-slate-900">
                    {NICHE_LABELS[n]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Domínio próprio (opcional)" error={err("host")} hint="Vazio = só o endereço da plataforma.">
              <input className={field} placeholder="loja.exemplo.com.br" value={draft.host} onChange={(e) => set("host", e.target.value)} />
            </Field>
            {!editing ? (
              <Field label="Nome da assistente virtual" error={err("assistantName")}>
                <input className={field} value={draft.assistantName} onChange={(e) => set("assistantName", e.target.value)} />
              </Field>
            ) : null}
          </section>

          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Fidelidade (o lojista só lê)</h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nome do programa" error={err("loyaltyProgramName")}>
                <input className={field} value={draft.loyaltyProgramName} onChange={(e) => set("loyaltyProgramName", e.target.value)} />
              </Field>
              <Field label="Unidade" error={err("loyaltyUnitLabel")}>
                <input className={field} value={draft.loyaltyUnitLabel} onChange={(e) => set("loyaltyUnitLabel", e.target.value)} />
              </Field>
              <Field label="Mecânica" error={err("loyaltyMode")}>
                <select className={field} value={draft.loyaltyMode} onChange={(e) => set("loyaltyMode", e.target.value as LoyaltyMode)}>
                  {LOYALTY_MODES.map((m) => (
                    <option key={m} value={m} className="text-slate-900">
                      {LOYALTY_MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Ícone" error={err("loyaltyIcon")} hint={planeAllowed ? undefined : "Avião: só no tema viagem (programa “Milhas”)."}>
                <div className="flex gap-1.5">
                  {LOYALTY_ICONS.map((icon) => {
                    const Icon = loyaltyIconComponent(icon);
                    const disabled = icon === "plane" && !planeAllowed;
                    return (
                      <button
                        key={icon}
                        type="button"
                        title={icon}
                        aria-pressed={draft.loyaltyIcon === icon}
                        disabled={disabled}
                        onClick={() => set("loyaltyIcon", icon)}
                        className={`flex h-10 flex-1 items-center justify-center rounded-lg border transition disabled:opacity-30 ${draft.loyaltyIcon === icon ? "border-[#FF5A1F] bg-[#FF5A1F]/20 text-[#FF5A1F]" : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"}`}
                      >
                        <Icon className="h-4 w-4" />
                      </button>
                    );
                  })}
                </div>
              </Field>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Área do cliente (o lojista só lê)</h3>
            <Field label="Tema da área do cliente" error={err("customerPortalTheme")} hint="Padrão Brasko: limpo, na cor da loja. Temático: avião, carimbos e milhas (Passaporte).">
              <select
                className={field}
                value={draft.customerPortalTheme}
                onChange={(e) => {
                  const theme = e.target.value as CustomerPortalTheme;
                  setDraft((d) => ({ ...d, customerPortalTheme: theme, enableStampsCollection: theme === "PASSPORT_TRAVEL" ? d.enableStampsCollection : false }));
                }}
              >
                {CUSTOMER_PORTAL_THEMES.map((t) => (
                  <option key={t} value={t} className="text-slate-900">
                    {CUSTOMER_PORTAL_THEME_LABELS[t]}
                  </option>
                ))}
              </select>
            </Field>
            <Check
              checked={draft.enableStampsCollection}
              onChange={(v) => set("enableStampsCollection", v)}
              label="Coleção de carimbos"
              hint={draft.customerPortalTheme === "PASSPORT_TRAVEL" ? "Mostra o grid de carimbos por destino." : "Só no tema temático."}
            />
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Módulos contratados</h3>
            <Check checked={draft.moduleDineIn} onChange={(v) => set("moduleDineIn", v)} label="Salão & Mesas" hint="Mesas com QR, conta, app do garçom e reservas." />
            <Check checked={draft.moduleMarketing} onChange={(v) => set("moduleMarketing", v)} label="Marketing e fidelidade" hint="Régua de disparos, programa de fidelidade e cupons." />
            <Check checked={draft.moduleErpFinance} onChange={(v) => set("moduleErpFinance", v)} label="Gestão avançada" hint="Estoque, fichas técnicas, DRE e conciliação." />
          </section>

          {editing ? (
            <section className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Busca e compartilhamento (opcional)</h3>
              <Field label="Título no Google" error={err("seoTitle")} hint="Vazio = gerado a partir do nome da loja.">
                <input className={field} maxLength={70} value={draft.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} />
              </Field>
              <Field label="Descrição" error={err("seoDescription")} hint="Vazio = gerada com a cidade, o tipo de negócio e as categorias.">
                <textarea className={`${field} h-20 py-2`} maxLength={200} value={draft.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} />
              </Field>
              <Field label="Imagem de compartilhamento (link https)" error={err("seoImageUrl")} hint="Ideal 1200×630. Vazio = logo da loja.">
                <input className={field} placeholder="https://cdn.usebrasko.com.br/..." value={draft.seoImageUrl} onChange={(e) => set("seoImageUrl", e.target.value)} />
              </Field>
              <Check checked={draft.seoHidden} onChange={(v) => set("seoHidden", v)} label="Loja em rascunho ou inativa" hint="Continua no ar, mas fica fora do Google e sem sitemap." />
            </section>
          ) : null}

          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">{editing ? "Proprietário" : "Proprietário inicial"}</h3>
            {!editing ? (
              <>
                <Field label="Nome" error={err("ownerName")}>
                  <input className={field} value={draft.ownerName} onChange={(e) => set("ownerName", e.target.value)} />
                </Field>
                <Field label="E-mail" error={err("ownerEmail")}>
                  <input type="email" className={field} value={draft.ownerEmail} onChange={(e) => set("ownerEmail", e.target.value)} />
                </Field>
              </>
            ) : (
              <p className="text-sm text-slate-400">{editing.ownerEmail ?? "Sem proprietário cadastrado."}</p>
            )}
            {editing && draft.ownerPassword ? (
              <Field label="Código do autenticador" error={err("totpCode")} hint="Pedido para trocar a senha do proprietário.">
                <CodeInput value={ownerCode} onChange={setOwnerCode} />
              </Field>
            ) : null}
            <Field
              label={editing ? "Redefinir senha (opcional)" : "Senha"}
              error={err(editing ? "newOwnerPassword" : "ownerPassword")}
              hint={editing ? "Em branco = mantém a atual. Trocar derruba as sessões abertas do proprietário." : "Mínimo de 8 caracteres."}
            >
              <input type="password" autoComplete="new-password" className={field} value={draft.ownerPassword} onChange={(e) => set("ownerPassword", e.target.value)} />
            </Field>
          </section>

          {editing ? <SuspensionSection key={String(editing.suspended)} tenant={editing} onDone={() => { router.refresh(); onClose(); }} /> : null}

          {editing ? (
            <DeleteSection
              tenant={editing}
              onDeleted={() => {
                router.refresh();
                onClose();
              }}
            />
          ) : null}
        </div>

        <div className="space-y-2 border-t border-white/10 px-5 py-4">
          {error ? (
            <p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 p-2.5 text-sm text-red-200">
              {error}
            </p>
          ) : null}
          <button
            type="button"
            onClick={submit}
            disabled={pending}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] font-extrabold text-white transition hover:bg-[#E04812] disabled:opacity-60"
          >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {editing ? "Salvar alterações" : "Criar loja"}
          </button>
        </div>
        </>
        )}
      </aside>
    </div>
  );
}

/** Lista de todas as lojas da plataforma, com criar e editar. */
export function SuperAdminTenants({
  tenants,
  baseDomain,
  panelHost = null,
  health = {},
}: {
  tenants: TenantOverview[];
  baseDomain: string | null;
  panelHost?: string | null;
  /** Semáforo de cada loja (ver a aba Saúde). */
  health?: Record<string, HealthLevel>;
}) {
  const [drawer, setDrawer] = useState<{ mode: "new" } | { mode: "edit"; tenant: TenantOverview } | null>(null);

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Lojas</h1>
          <p className="text-sm text-slate-400">{tenants.length} cadastrada{tenants.length === 1 ? "" : "s"} na plataforma.</p>
        </div>
        <button
          type="button"
          onClick={() => setDrawer({ mode: "new" })}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#FF5A1F] px-4 text-sm font-extrabold text-white hover:bg-[#E04812]"
        >
          <Plus className="h-4 w-4" /> Nova loja
        </button>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#1B1F24]">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-white/10 text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">Loja</th>
              <th className="px-4 py-3">Endereço</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Módulos</th>
              <th className="px-4 py-3">Fidelidade</th>
              <th className="px-4 py-3">Criada em</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {tenants.map((t) => {
              const modules = activeModuleNames(t.modules);
              const Icon = loyaltyIconComponent(t.loyalty.icon);
              return (
                <tr key={t.id} className="hover:bg-white/[0.03]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: t.primaryColor }} aria-hidden />
                      <div>
                        <p className="font-semibold text-white">{t.name}</p>
                        <p className="text-xs text-slate-500">
                          {NICHE_LABELS[t.niche]} · {t.ownerEmail ?? "sem proprietário"}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-300">{tenantAddress({ slug: t.slug, host: t.host, baseDomain })}</td>
                  <td className="px-4 py-3">
                    {health[t.id] && health[t.id] !== "OFF" ? (
                      <Link href={`/super-admin/saude#${t.slug}`} title={HEALTH_LABEL[health[t.id]]} aria-label={`Saúde: ${HEALTH_LABEL[health[t.id]]}`} className="mr-2 inline-block align-middle">
                        <span className={`block h-2.5 w-2.5 rounded-full ${HEALTH_DOT[health[t.id]]}`} />
                      </Link>
                    ) : null}
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${t.isOpen ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-500/20 text-slate-300"}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${t.isOpen ? "bg-emerald-400" : "bg-slate-400"}`} />
                      {t.suspended ? "Suspensa" : t.isOpen ? "Aberta" : "Fechada"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-300">{modules.length ? modules.join(", ") : <span className="text-slate-500">Só o núcleo</span>}</td>
                  <td className="px-4 py-3 text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Icon className="h-3.5 w-3.5 text-[#FF5A1F]" aria-hidden />
                      {loyaltySummary(t.loyalty)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-400">{new Date(t.createdAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setDrawer({ mode: "edit", tenant: t })}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Editar
                    </button>
                  </td>
                </tr>
              );
            })}
            {tenants.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                  Nenhuma loja cadastrada ainda.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {drawer ? (
        <TenantDrawer key={drawer.mode === "edit" ? drawer.tenant.id : "new"} editing={drawer.mode === "edit" ? drawer.tenant : null} onClose={() => setDrawer(null)} platform={{ baseDomain, panelHost }} />
      ) : null}
    </section>
  );
}
