"use client";

import { ArrowRight, Check, CheckCircle2, ExternalLink, Loader2, MapPin, Monitor, Pencil, Plus, PrinterCheck, Sparkles, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";

import {
  completeActivation,
  quickAddProduct,
  saveActivationDelivery,
  saveActivationIdentity,
  saveActivationPayments,
  saveActivationPrint,
  saveAssistantName,
  setModuleActive,
} from "@/actions/onboarding-admin";
import type { ActionResult } from "@/actions/result";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseCityLabel, type CitySuggestion } from "@/core/delivery/city";
import { haversineKm } from "@/core/delivery/quote";
import { fetchCities } from "@/lib/city-client";
import type { AssistantIdentity } from "@/core/onboarding/assistant";
import {
  buildNotebook,
  firstName,
  flowBubbles,
  menuGreeting,
  nextStepAfter,
  paymentOptions,
  repeatDayHours,
  shouldGreet,
  startingStep,
  summarizeStep,
  WEEK_ORDER,
  type PaymentOptionId,
} from "@/core/onboarding/flow";
import { computeWizard, moduleOffers, type DeliveryMode, type PrintChoice, type WizardFacts, type WizardStepId } from "@/core/onboarding/wizard";
import type { StoreModules } from "@/core/store/modules";
import type { OpeningHours } from "@/core/store/opening-hours";
import { cn, formatPhone } from "@/lib/utils";

import { AssistantAvatar } from "./assistant-avatar";
import { CityPicker } from "./city-picker";
import { ImageUpload } from "./image-upload";
import { reaisToCents } from "./money";
import { OnboardingNotebook } from "./onboarding-notebook";
import { useStorefrontOrigin } from "./storefront-origin-context";
import { actionErrorMessage } from "./use-run-action";

const AddressMap = dynamic(() => import("@/components/storefront/address-map"), {
  ssr: false,
  loading: () => <div className="h-[340px] animate-pulse rounded-xl bg-slate-100" />,
});

const inputCls = "border-slate-300 bg-white text-slate-900";
const DAY_NAMES = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const SKIP_COOKIE = "pb_skip_activation";

export type ActivationInitial = {
  identity: { name: string; phone: string; primaryColor: string; address: string; minOrder: string; eta: string; openingHours: OpeningHours };
  delivery: { city: string; pin: { lat: number; lon: number } | null; bands: Array<{ maxKm: string; fee: string }> };
};

function parseKm(value: string): number | null {
  const n = Number(value.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Conversa guiada da assistente (1 foco por vez, sem chat livre e sem voz) + caderno de progresso ao vivo. */
export function AssistantGuidedFlow({
  initialFacts,
  initial,
  assistant: initialAssistant,
  modules: initialModules,
  ownerName,
  categories,
}: {
  initialFacts: WizardFacts;
  initial: ActivationInitial;
  assistant: AssistantIdentity;
  modules: StoreModules;
  ownerName: string;
  categories: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const storefront = useStorefrontOrigin();
  const [facts, setFacts] = useState<WizardFacts>(initialFacts);
  const progress = useMemo(() => computeWizard(facts), [facts]);
  const [active, setActive] = useState<WizardStepId | null>(() => (shouldGreet(computeWizard(initialFacts)) ? null : startingStep(computeWizard(initialFacts))));
  const [finished, setFinished] = useState(false);
  const [assistant, setAssistant] = useState(initialAssistant);
  const [modules, setModules] = useState(initialModules);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [renaming, setRenaming] = useState(false);
  const [assistantDraft, setAssistantDraft] = useState(initialAssistant.name);

  /* Etapa 1 */
  const [name, setName] = useState(initial.identity.name);
  const [phone, setPhone] = useState(initial.identity.phone);
  const [color, setColor] = useState(initial.identity.primaryColor);
  const [address, setAddress] = useState(initial.identity.address);
  const [minOrder, setMinOrder] = useState(initial.identity.minOrder);
  const [eta, setEta] = useState(initial.identity.eta);
  const [hours, setHours] = useState<OpeningHours>(initial.identity.openingHours);
  /* Etapa 2 */
  const [mode, setMode] = useState<DeliveryMode | null>(facts.deliveryMode);
  const [city, setCity] = useState(initial.delivery.city);
  const [pin, setPin] = useState(initial.delivery.pin);
  /* Centro da cidade escolhida na busca: é onde o mapa abre. Com um ponto já confirmado, o ponto manda. */
  const [cityCenter, setCityCenter] = useState<{ lat: number; lon: number } | null>(initial.delivery.pin);
  const [cityConfirmed, setCityConfirmed] = useState(Boolean(initial.delivery.pin && parseCityLabel(initial.delivery.city)));
  const [resolvingCity, setResolvingCity] = useState(false);
  const [picking, setPicking] = useState(false);
  const [bands, setBands] = useState(initial.delivery.bands);
  /* Etapa 3 */
  const [productName, setProductName] = useState("");
  const [productPrice, setProductPrice] = useState("");
  const [productImage, setProductImage] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [addedNow, setAddedNow] = useState<string[]>([]);
  /* Etapa 4 */
  const [payment, setPayment] = useState<PaymentOptionId | null>(facts.paymentOnDelivery ? "ON_DELIVERY" : facts.asaasConfigured ? "ONLINE" : null);
  /* Etapa 5 */
  const [printSaved, setPrintSaved] = useState<PrintChoice | null>(facts.printChoice);

  const notebook = useMemo(() => buildNotebook(progress, active), [progress, active]);
  const bubbles = useMemo(() => (active ? flowBubbles(progress, active) : []), [progress, active]);
  const greeting = menuGreeting(facts.activeProducts);
  const first = firstName(ownerName);

  /* Leva a tela até a etapa em foco quando ela muda (não na primeira renderização). */
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (active) document.getElementById(`step-${active}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [active]);

  /** Roda uma ação do servidor; só segue se deu certo. O estado local já reflete o que foi salvo (sem refresh). */
  function call<T>(action: () => Promise<ActionResult<T>>, onOk: (data: T) => void) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          setError(actionErrorMessage(result));
          return;
        }
        onOk(result.data);
      } catch {
        setError("Não consegui salvar agora. Tente de novo em instantes.");
      }
    });
  }

  /** Aplica o que foi salvo e conduz a conversa para a próxima etapa pendente. */
  function answered(from: WizardStepId, patch: Partial<WizardFacts>) {
    const next = { ...facts, ...patch };
    setFacts(next);
    setError(null);
    const target = nextStepAfter(computeWizard(next), from);
    setActive(target ?? from);
  }

  function skipToPanel() {
    try {
      document.cookie = `${SKIP_COOKIE}=1; path=/; max-age=43200; samesite=lax`;
    } catch {
      /* sem cookie o painel só volta a oferecer o roteiro */
    }
    router.push("/admin/pedidos");
  }

  function openStep(id: WizardStepId) {
    setError(null);
    setActive(id);
    document.getElementById(`step-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ----------------------------- etapa 1 ----------------------------- */
  function repeatHours() {
    const source = WEEK_ORDER.find((d) => hours[d].enabled) ?? "1";
    setHours((h) => repeatDayHours(h, source));
  }

  function saveIdentity() {
    const minOrderCents = reaisToCents(minOrder);
    if (minOrderCents === null) return setError("O pedido mínimo está inválido. Use 0 se não houver.");
    const digits = phone.replace(/\D/g, "");
    call(
      () => saveActivationIdentity({ name, phoneWhatsapp: digits, address, primaryColor: color, minOrderCents, estimatedDeliveryMinutes: Number(eta), openingHours: hours }),
      () => answered("identity", { name: name.trim(), phoneWhatsapp: `55${digits}`, hasAddress: address.trim().length > 0, openingHours: hours }),
    );
  }

  /* ----------------------------- etapa 2 ----------------------------- */
  function pickCity(picked: CitySuggestion) {
    setCity(picked.label);
    setCityCenter({ lat: picked.lat, lon: picked.lon });
    setCityConfirmed(true);
    setError(null);
    /* Um ponto marcado em OUTRA cidade (a mais de 60 km do centro) não vale mais: o mapa abre na cidade nova. */
    setPin((current) => (current && haversineKm(current.lat, current.lon, picked.lat, picked.lon) > 60 ? null : current));
    setPicking(false);
  }

  /** Abre o mapa na cidade certa. Se o dono só digitou o nome, busca a cidade agora (nunca cai numa cidade padrão). */
  async function openMap() {
    setError(null);
    if (pin || cityCenter) return setPicking(true);
    const text = city.trim();
    if (text.length < 2) return setError("Escolha a cidade de atendimento antes de marcar o ponto no mapa.");
    setResolvingCity(true);
    try {
      const [first] = await fetchCities(text);
      if (!first) return setError("Não encontramos essa cidade. Confira o nome e escolha uma da lista.");
      pickCity(first);
      setPicking(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível buscar a cidade agora.");
    } finally {
      setResolvingCity(false);
    }
  }

  function saveDelivery() {
    if (mode === "PICKUP_ONLY") {
      call(
        () => saveActivationDelivery({ mode: "PICKUP_ONLY" }),
        () => answered("delivery", { deliveryMode: "PICKUP_ONLY" }),
      );
      return;
    }
    if (!cityConfirmed || !parseCityLabel(city)) return setError("Escolha a cidade de atendimento na lista (ex.: Manoel Ribas - PR).");
    if (!pin) return setError("Falta confirmar no mapa o ponto exato da sua cozinha.");
    const parsed = bands.map((b) => ({ maxKm: parseKm(b.maxKm), feeCents: reaisToCents(b.fee) }));
    if (parsed.some((b) => b.maxKm === null || b.feeCents === null)) return setError("Confira os km e os valores das faixas de frete.");
    const clean = parsed as Array<{ maxKm: number; feeCents: number }>;
    call(
      () => saveActivationDelivery({ mode: "DELIVERY", city, baseLatitude: pin.lat, baseLongitude: pin.lon, bands: clean }),
      () => answered("delivery", { deliveryMode: "DELIVERY", pinConfirmed: true, deliveryRulesSaved: true }),
    );
  }

  /* ----------------------------- etapa 3 ----------------------------- */
  function addProduct() {
    const priceCents = reaisToCents(productPrice);
    if (priceCents === null || priceCents < 1) return setError("Informe o preço do produto.");
    const added = productName.trim();
    call(
      () => quickAddProduct({ name: productName, priceCents, imageUrl: productImage, ...(categoryId ? { categoryId } : {}) }),
      () => {
        setFacts((f) => ({ ...f, activeProducts: f.activeProducts + 1 }));
        setAddedNow((list) => [...list, added]);
        setProductName("");
        setProductPrice("");
        setProductImage(null);
      },
    );
  }

  /* ----------------------------- etapa 4 ----------------------------- */
  function savePayments() {
    if (!payment) return;
    const onDelivery = payment === "ON_DELIVERY";
    call(
      () => saveActivationPayments({ paymentOnDelivery: onDelivery }),
      () => answered("payments", { paymentOnDelivery: onDelivery }),
    );
  }

  /* ----------------------------- etapa 5 ----------------------------- */
  /** Escolher já salva a impressão (nada de abrir outra tela para gravar). */
  function choosePrint(choice: PrintChoice) {
    call(
      () => saveActivationPrint({ choice }),
      () => {
        setPrintSaved(choice);
        setFacts((f) => ({ ...f, printChoice: choice, printReviewed: true }));
      },
    );
  }

  function finish() {
    call(
      () => completeActivation(),
      () => {
        setFinished(true);
        window.scrollTo({ top: 0 });
      },
    );
  }

  function renameAssistant() {
    call(
      () => saveAssistantName({ name: assistantDraft }),
      (data) => {
        setAssistant((a) => ({ ...a, name: data.name }));
        setRenaming(false);
      },
    );
  }

  function toggleModule(key: keyof StoreModules, on: boolean) {
    call(
      () => setModuleActive({ key, on }),
      (next) => setModules(next),
    );
  }

  /* =========================== celebração =========================== */
  if (finished) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <AssistantAvatar assistant={assistant} className="mx-auto h-24 w-24" />
          <h1 className="text-2xl font-extrabold">
            Tudo pronto{first ? `, ${first}` : ""}! 🎉
          </h1>
          <p className="text-sm text-slate-600">Sua loja já pode receber pedidos. Eu continuo por aqui sempre que precisar.</p>
          <div className="flex flex-col gap-2 pt-2 sm:flex-row">
            <Button type="button" onClick={() => router.push("/admin/pedidos")} className="h-12 flex-1 bg-brand font-bold text-brand-fg hover:bg-brand">
              Abrir Painel de Pedidos (KDS) <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
            <Link href={storefront ? `${storefront}/cardapio` : "/cardapio"} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900 hover:bg-slate-50">
              Ver meu cardápio como cliente <ExternalLink className="h-4 w-4" />
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="mb-3 flex items-center gap-2 text-sm font-extrabold">
            <Sparkles className="h-4 w-4 text-brand" /> Quer ir além? Ative quando quiser
          </p>
          <ul className="space-y-2">
            <li className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">Cadastrar Motoboys e equipe</p>
                <p className="text-xs text-slate-500">Contas da cozinha, garçons e entregadores.</p>
              </div>
              <Link href="/admin/config?aba=equipe" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold hover:bg-slate-50">
                Cadastrar
              </Link>
            </li>
            {moduleOffers(modules).map((offer) => (
              <li key={offer.key} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">{offer.title}</p>
                  <p className="text-xs text-slate-500">{offer.description}</p>
                </div>
                <Button type="button" size="sm" disabled={pending} variant={offer.active ? "outline" : "primary"} onClick={() => toggleModule(offer.key, !offer.active)} className={offer.active ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "bg-brand text-brand-fg hover:bg-brand"}>
                  {offer.active ? "Ativado ✓" : "Ativar"}
                </Button>
              </li>
            ))}
          </ul>
          {error ? <p className="mt-3 text-sm font-semibold text-red-600">{error}</p> : null}
        </div>
      </div>
    );
  }

  /* ============================ conversa ============================ */
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-6">
      <OnboardingNotebook notebook={notebook} assistantName={assistant.name} onSelect={openStep} />

      <section aria-label={`Conversa com a ${assistant.name}`} className="order-last space-y-4 lg:order-first">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative">
              <AssistantAvatar assistant={assistant} className="h-11 w-11" />
              <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-500" aria-hidden />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold">{assistant.name}</p>
              <p className="text-xs font-medium text-emerald-600">online agora</p>
            </div>
          </div>
          <button type="button" onClick={skipToPanel} className="shrink-0 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            Ir para o painel agora
          </button>
        </div>

        {/* Boas-vindas */}
        <Bubble assistant={assistant}>
          <p className="text-sm">
            Oi{first ? `, ${first}` : ""}! Eu sou a {assistant.name} e vou deixar a sua loja pronta para receber pedidos em uns 5 minutos. É um passo de cada vez, e você ajusta tudo depois quando quiser.
          </p>
          {active === null ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Chip primary onClick={() => setActive(startingStep(progress))}>
                Vamos começar
              </Chip>
              <Chip onClick={() => setRenaming((v) => !v)}>Mudar meu nome</Chip>
            </div>
          ) : null}
          {renaming ? (
            <div className="mt-3 flex max-w-xs items-center gap-2">
              <Input className={inputCls} value={assistantDraft} onChange={(e) => setAssistantDraft(e.target.value)} maxLength={30} aria-label="Nome da assistente" />
              <Button type="button" variant="outline" disabled={pending || assistantDraft.trim() === assistant.name} onClick={renameAssistant} className="border-slate-300 bg-white text-slate-900">
                Salvar
              </Button>
            </div>
          ) : null}
        </Bubble>

        {bubbles.map((bubble) =>
          bubble.status === "summary" ? (
            <div key={bubble.id} id={`step-${bubble.id}`} className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5">
              <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-emerald-900">
                <Check className="h-4 w-4 shrink-0" />
                <span className="truncate">{summarizeStep(bubble.id, facts)}</span>
              </p>
              <button type="button" onClick={() => openStep(bubble.id)} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100">
                <Pencil className="h-3 w-3" /> Alterar
              </button>
            </div>
          ) : (
            <div key={bubble.id} id={`step-${bubble.id}`} className="scroll-mt-40 space-y-3 lg:scroll-mt-24">
              {bubble.id === "identity" ? (
                <>
                  <Bubble assistant={assistant}>
                    <p className="text-sm">Primeiro, o básico da loja. Confirme os dados abaixo; se algo estiver diferente, é só ajustar.</p>
                  </Bubble>
                  <Block>
                    <Field label="Nome da loja">
                      <Input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
                    </Field>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="WhatsApp de atendimento">
                        <Input className={inputCls} value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} inputMode="tel" placeholder="(44) 99999-9999" />
                      </Field>
                      <Field label="Cor da marca">
                        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Cor da marca" className="h-11 w-full cursor-pointer rounded-xl border border-slate-300 bg-white p-1" />
                      </Field>
                    </div>
                    <Field label="Endereço da loja">
                      <Input className={inputCls} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} placeholder="Rua, número - bairro, cidade" />
                    </Field>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Pedido mínimo (R$)">
                        <Input className={inputCls} value={minOrder} onChange={(e) => setMinOrder(e.target.value)} inputMode="decimal" placeholder="0,00" />
                      </Field>
                      <Field label="Tempo estimado de entrega (min)">
                        <Input className={inputCls} value={eta} onChange={(e) => setEta(e.target.value)} inputMode="numeric" />
                      </Field>
                    </div>
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium text-slate-700">Horários de funcionamento</p>
                        <button type="button" onClick={repeatHours} className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100">
                          Repetir horário de Seg a Dom
                        </button>
                      </div>
                      {WEEK_ORDER.map((d) => {
                        const day = hours[d];
                        return (
                          <div key={d} className="flex items-center gap-2 text-sm">
                            <label className="flex w-28 shrink-0 items-center gap-2 font-medium">
                              <input type="checkbox" checked={day.enabled} onChange={(e) => setHours((h) => ({ ...h, [d]: { ...h[d], enabled: e.target.checked } }))} className="h-4 w-4 accent-brand" />
                              {DAY_NAMES[Number(d)]}
                            </label>
                            <input type="time" value={day.open} disabled={!day.enabled} onChange={(e) => setHours((h) => ({ ...h, [d]: { ...h[d], open: e.target.value } }))} aria-label={`Abertura ${DAY_NAMES[Number(d)]}`} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 disabled:opacity-40" />
                            <span className="text-slate-400">às</span>
                            <input type="time" value={day.close} disabled={!day.enabled} onChange={(e) => setHours((h) => ({ ...h, [d]: { ...h[d], close: e.target.value } }))} aria-label={`Fechamento ${DAY_NAMES[Number(d)]}`} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 disabled:opacity-40" />
                          </div>
                        );
                      })}
                    </div>
                    <Submit error={error} busy={pending} onClick={saveIdentity} label="Está certo, continuar" />
                  </Block>
                </>
              ) : null}

              {bubble.id === "delivery" ? (
                <>
                  <Bubble assistant={assistant}>
                    <p className="text-sm font-semibold">Você vai fazer entregas ou só retirada no balcão?</p>
                  </Bubble>
                  <Block>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <ChoiceCard selected={mode === "DELIVERY"} onClick={() => setMode("DELIVERY")} title="Entregas e retirada" text="O cliente escolhe entre receber em casa ou retirar." />
                      <ChoiceCard selected={mode === "PICKUP_ONLY"} onClick={() => setMode("PICKUP_ONLY")} title="Só retirada no balcão" text="Sem frete e sem faixas para preencher." />
                    </div>
                    {mode === "PICKUP_ONLY" ? <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Combinado, a loja vai aceitar só retirada. Quando quiser entregar, é só mudar em Áreas e Frete.</p> : null}
                    {mode === "DELIVERY" ? (
                      <div className="space-y-4">
                        <Field label="Cidade de atendimento">
                          <CityPicker
                            value={city}
                            confirmed={cityConfirmed}
                            onTextChange={(text) => {
                              setCity(text);
                              setCityConfirmed(false);
                            }}
                            onPick={pickCity}
                          />
                        </Field>
                        <div className="space-y-3">
                          <div>
                            <p className="text-sm font-semibold">Onde fica a sua cozinha?</p>
                            <p className="text-xs text-slate-500">{pin ? `Ponto confirmado (${pin.lat.toFixed(5)}, ${pin.lon.toFixed(5)}). É daqui que contamos a distância e saem as rotas.` : "Arraste o mapa até o pino ficar bem na porta da loja e confirme."}</p>
                          </div>
                          {picking ? (
                            <AddressMap
                              storeMode
                              heightClass="h-[340px]"
                              lat={(pin ?? cityCenter)?.lat ?? 0}
                              lon={(pin ?? cityCenter)?.lon ?? 0}
                              city={city}
                              onConfirm={(lat, lon) => {
                                setPin({ lat, lon });
                                setPicking(false);
                              }}
                              onCancel={() => setPicking(false)}
                            />
                          ) : (
                            <Button type="button" variant="outline" disabled={resolvingCity} onClick={() => void openMap()} className="border-slate-300 bg-white text-slate-900">
                              {resolvingCity ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <MapPin className="mr-1.5 h-4 w-4" />} {pin ? "Ajustar o ponto no mapa" : "Marcar no mapa"}
                            </Button>
                          )}
                        </div>
                        <div className="space-y-2">
                          <p className="text-sm font-medium text-slate-700">Quanto cobrar de frete por distância</p>
                          {bands.map((b, i) => (
                            <div key={i} className="flex items-center gap-2">
                              <span className="text-xs text-slate-500">até</span>
                              <Input className={cn(inputCls, "w-24")} value={b.maxKm} inputMode="decimal" aria-label={`Faixa ${i + 1} km`} onChange={(e) => setBands((all) => all.map((x, j) => (j === i ? { ...x, maxKm: e.target.value } : x)))} />
                              <span className="text-xs text-slate-500">km · R$</span>
                              <Input className={cn(inputCls, "w-24")} value={b.fee} inputMode="decimal" aria-label={`Faixa ${i + 1} valor`} onChange={(e) => setBands((all) => all.map((x, j) => (j === i ? { ...x, fee: e.target.value } : x)))} />
                              <button type="button" aria-label="Remover faixa" disabled={bands.length <= 1} onClick={() => setBands((all) => all.filter((_, j) => j !== i))} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600 disabled:opacity-30">
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          ))}
                          {bands.length < 10 ? (
                            <Button type="button" variant="outline" size="sm" onClick={() => setBands((all) => [...all, { maxKm: "", fee: "" }])} className="border-slate-300 bg-white text-slate-900">
                              <Plus className="mr-1 h-4 w-4" /> Adicionar faixa
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                    <Submit error={error} busy={pending} disabled={mode === null} onClick={saveDelivery} label="Continuar" />
                  </Block>
                </>
              ) : null}

              {bubble.id === "menu" ? (
                <>
                  <Bubble assistant={assistant}>
                    <p className="text-sm font-semibold">{greeting.text}</p>
                    {greeting.kind !== "ready" ? <p className="mt-1 text-xs text-slate-500">Fotos, categorias e adicionais você refina depois no Cardápio.</p> : <p className="mt-1 text-xs text-slate-500">Pode seguir, ou adicionar mais um item aqui mesmo.</p>}
                    {greeting.canAdvance ? (
                      <div className="mt-3">
                        <Chip primary onClick={() => answered("menu", {})}>
                          Está bom, continuar
                        </Chip>
                      </div>
                    ) : null}
                  </Bubble>
                  <Block>
                    {addedNow.length > 0 ? (
                      <ul className="flex flex-wrap gap-1.5">
                        {addedNow.map((n, i) => (
                          <li key={`${n}-${i}`} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                            <Check className="h-3 w-3" /> {n}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <div className="grid items-start gap-4 sm:grid-cols-[9rem_1fr]">
                      <div>
                        <ImageUpload value={productImage} onChange={setProductImage} />
                      </div>
                      <div className="space-y-3">
                        <Field label="Nome do produto">
                          <Input className={inputCls} value={productName} onChange={(e) => setProductName(e.target.value)} maxLength={80} placeholder="X-Burger" />
                        </Field>
                        <div className="grid gap-3 sm:grid-cols-2">
                          {categories.length > 0 ? (
                            <Field label="Categoria">
                              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900">
                                {categories.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                            </Field>
                          ) : null}
                          <Field label="Preço (R$)">
                            <Input className={inputCls} value={productPrice} onChange={(e) => setProductPrice(e.target.value)} inputMode="decimal" placeholder="25,90" />
                          </Field>
                        </div>
                      </div>
                    </div>
                    {error ? <ErrorLine text={error} /> : null}
                    <Button type="button" disabled={pending || productName.trim().length < 2 || !productPrice} onClick={addProduct} className="h-11 bg-slate-900 text-white hover:bg-slate-700">
                      {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />} Adicionar ao cardápio
                    </Button>
                  </Block>
                </>
              ) : null}

              {bubble.id === "payments" ? (
                <>
                  <Bubble assistant={assistant}>
                    <p className="text-sm font-semibold">Como você quer receber os pedidos agora?</p>
                    <p className="mt-1 text-xs text-slate-500">Dá para mudar isso depois em Configurações, sem perder nada.</p>
                  </Bubble>
                  <Block>
                    <div className="grid gap-3">
                      {paymentOptions(facts).map((option) =>
                        option.id === "ONLINE" ? (
                          <ChoiceCard
                            key={option.id}
                            selected={payment === "ONLINE"}
                            disabled={!option.enabled}
                            onClick={() => setPayment("ONLINE")}
                            title="Pix online / cartão pelo site"
                            text={option.enabled ? "O cliente paga pelo site e o pedido já chega pago, direto na sua conta." : "Ainda não está ativo na sua loja. Dá para conectar a sua conta do Asaas em Configurações → Pagamentos."}
                          />
                        ) : (
                          <ChoiceCard key={option.id} selected={payment === "ON_DELIVERY"} onClick={() => setPayment("ON_DELIVERY")} title="Começar recebendo na entrega (dinheiro / maquininha)" text="O cliente paga ao receber ou retirar. É o jeito mais rápido de começar." />
                        ),
                      )}
                    </div>
                    {!facts.asaasConfigured ? (
                      <p className="text-xs text-slate-600">
                        Quer receber Pix e cartão pelo site agora?{" "}
                        <Link href="/admin/config?aba=pagamentos" className="font-bold text-brand underline">
                          Conecte a sua conta do Asaas
                        </Link>
                        . O dinheiro cai direto na sua conta. Depois é só voltar aqui.
                      </p>
                    ) : null}
                    <Submit error={error} busy={pending} disabled={!payment} onClick={savePayments} label="Continuar" />
                  </Block>
                </>
              ) : null}

              {bubble.id === "printing" ? (
                <>
                  <Bubble assistant={assistant}>
                    <p className="text-sm font-semibold">Como os pedidos vão chegar na sua cozinha?</p>
                    <p className="mt-1 text-xs text-slate-500">Escolha uma opção e eu já deixo salvo.</p>
                  </Bubble>
                  <Block>
                    <div className="grid gap-3">
                      <ChoiceCard selected={printSaved === "THERMAL_AGENT"} disabled={pending} onClick={() => choosePrint("THERMAL_AGENT")} icon={<PrinterCheck className="h-5 w-5" />} title="Impressora térmica" text="Imprime sozinha, sem janela. A instalação do programa de impressão fica em Configurações → Impressão." />
                      <ChoiceCard selected={printSaved === "BROWSER"} disabled={pending} onClick={() => choosePrint("BROWSER")} icon={<Monitor className="h-5 w-5" />} title="Pelo navegador" text="O computador da cozinha, com o painel aberto, imprime na impressora que ele já usa." />
                      <ChoiceCard selected={printSaved === "NONE"} disabled={pending} onClick={() => choosePrint("NONE")} icon={<CheckCircle2 className="h-5 w-5" />} title="Só na tela de Pedidos (KDS)" text="Sem papel: a cozinha acompanha tudo na tela. Dá para ligar a impressão quando quiser." />
                    </div>
                    {printSaved ? <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700"><Check className="h-4 w-4" /> Salvo. Você pode trocar quando quiser.</p> : null}
                    {error ? <ErrorLine text={error} /> : null}
                  </Block>
                </>
              ) : null}
            </div>
          ),
        )}

        {active !== null && progress.canComplete ? (
          <div className="space-y-3">
            <Bubble assistant={assistant}>
              <p className="text-sm font-semibold">Pronto{first ? `, ${first}` : ""}! Está tudo certo para abrir a sua loja.</p>
              <p className="mt-1 text-xs text-slate-500">Se quiser rever alguma resposta, use o botão Alterar acima.</p>
              <div className="mt-3">
                <Button type="button" onClick={finish} disabled={pending} className="h-12 bg-brand px-5 font-bold text-brand-fg hover:bg-brand">
                  {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                  Concluir ativação e abrir a loja
                </Button>
              </div>
              {error ? <ErrorLine text={error} /> : null}
            </Bubble>
          </div>
        ) : null}
      </section>
    </div>
  );
}

/* ---------------------------- peças visuais ---------------------------- */

function Bubble({ assistant, children }: { assistant: AssistantIdentity; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <AssistantAvatar assistant={assistant} className="h-9 w-9" />
      <div className="min-w-0 max-w-[40rem] rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3 shadow-sm">{children}</div>
    </div>
  );
}

function Block({ children }: { children: ReactNode }) {
  return <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:ml-12">{children}</div>;
}

function Chip({ children, onClick, primary }: { children: ReactNode; onClick: () => void; primary?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cn("rounded-full border px-4 py-2 text-sm font-bold transition", primary ? "border-brand bg-brand text-brand-fg hover:bg-brand" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50")}>
      {children}
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}

function ErrorLine({ text }: { text: string }) {
  return (
    <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-sm font-semibold text-red-700">
      {text}
    </p>
  );
}

function ChoiceCard({ selected, onClick, title, text, icon, disabled }: { selected: boolean; onClick: () => void; title: string; text: string; icon?: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn("flex w-full items-start gap-3 rounded-xl border-2 p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50", selected ? "border-brand bg-amber-50" : "border-slate-200 bg-white hover:border-slate-300")}
    >
      {icon ? <span className="mt-0.5 text-brand">{icon}</span> : null}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold">{title}</span>
        <span className="block text-xs text-slate-500">{text}</span>
      </span>
      <span className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2", selected ? "border-brand bg-brand text-white" : "border-slate-300")}>{selected ? <Check className="h-3 w-3" /> : null}</span>
    </button>
  );
}

function Submit({ error, busy, disabled, onClick, label }: { error: string | null; busy: boolean; disabled?: boolean; onClick: () => void; label: string }) {
  return (
    <div className="space-y-2">
      {error ? <ErrorLine text={error} /> : null}
      <Button type="button" onClick={onClick} disabled={busy || disabled} className="h-12 w-full bg-brand font-bold text-brand-fg hover:bg-brand sm:w-auto sm:px-8">
        {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
        {label}
        {busy ? null : <ArrowRight className="ml-1.5 h-4 w-4" />}
      </Button>
    </div>
  );
}
