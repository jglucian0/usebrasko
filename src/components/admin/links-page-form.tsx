"use client";

import { ArrowDown, ArrowUp, ExternalLink, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";

import { saveLinksPageAction, type LinksPageState } from "@/actions/links-admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { LINK_ICON_LABELS, LINK_ICONS, MAX_LINKS, newLinkId, type LinkIcon, type LinkItem } from "@/core/store/links-page";

import { FormField } from "./form-field";
import { useStorefrontOrigin } from "./storefront-origin-context";
import { ImageUpload } from "./image-upload";
import { isFormDirty } from "./sticky-save-bar";
import { Toast, type ToastState } from "./toast";
import { useRunAction } from "./use-run-action";

const inputCls = "border-slate-300 bg-white text-slate-900";

/**
 * Página de links (/links, a "linktree" da bio): o dono troca a foto, edita, apaga, reordena e adiciona links
 * (por exemplo, grupos de WhatsApp). Sem nada salvo, o editor começa com os links automáticos da loja.
 */
export function LinksPageForm({ state }: { state: LinksPageState }) {
  const { run, isPending, error } = useRunAction();
  /* No painel único o "/links" cairia na loja padrão: abre sempre no endereço da PRÓPRIA loja. */
  const storefront = useStorefrontOrigin();
  const [toast, setToast] = useState<ToastState>(null);
  const dismiss = useCallback(() => setToast(null), []);

  const initial = {
    avatarUrl: state.saved?.avatarUrl ?? null,
    title: state.saved?.title ?? "",
    tagline: state.saved?.tagline ?? "",
    locationLine: state.saved?.locationLine ?? "",
    infoLine: state.saved?.infoLine ?? "",
    links: state.saved?.links ?? state.defaults,
  };
  const [saved, setSaved] = useState(initial);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initial.avatarUrl);
  const [title, setTitle] = useState(initial.title);
  const [tagline, setTagline] = useState(initial.tagline);
  const [locationLine, setLocationLine] = useState(initial.locationLine);
  const [infoLine, setInfoLine] = useState(initial.infoLine);
  const [links, setLinks] = useState<LinkItem[]>(initial.links);
  const dirty = isFormDirty({ avatarUrl, title, tagline, locationLine, infoLine, links }, saved);

  if (state.flagship) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-extrabold text-slate-900">Página de links</h2>
        <p className="mt-1 text-sm text-slate-500">A página de links desta loja é fixa e não é editada por aqui.</p>
      </section>
    );
  }

  function patch(id: string, change: Partial<LinkItem>) {
    setLinks((list) => list.map((l) => (l.id === id ? { ...l, ...change } : l)));
  }
  function move(index: number, direction: -1 | 1) {
    setLinks((list) => {
      const next = [...list];
      const target = index + direction;
      if (target < 0 || target >= next.length) return list;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }
  function add() {
    setLinks((list) => [...list, { id: newLinkId(list.map((l) => l.id)), label: "", hint: "", url: "", icon: "group" as LinkIcon, highlight: false }]);
  }

  function save() {
    run(
      () => saveLinksPageAction({ avatarUrl, title: title || null, tagline: tagline || null, locationLine: locationLine || null, infoLine: infoLine || null, links }),
      (data) => {
        setSaved({ avatarUrl: data.avatarUrl, title: data.title ?? "", tagline: data.tagline ?? "", locationLine: data.locationLine ?? "", infoLine: data.infoLine ?? "", links: data.links });
        setLinks(data.links);
        setToast({ kind: "success", message: "Página de links atualizada." });
      },
    );
  }

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5">
      <Toast toast={toast} onDismiss={dismiss} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-slate-900">Página de links</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            É a página <strong>/links</strong> da sua loja, para colocar na bio do Instagram. Adicione grupos de WhatsApp, cardápio, localização ou qualquer link.
          </p>
        </div>
        <a href={storefront ? `${storefront}/links` : "/links"} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 underline-offset-2 hover:underline">
          Ver página <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      <FormField label="Foto da página" hint="Aparece no topo, em círculo. Sem foto própria, usa o logo do cardápio.">
        <ImageUpload value={avatarUrl ?? state.logoUrl} onChange={setAvatarUrl} folder="logo" />
      </FormField>
      {avatarUrl ? (
        <button type="button" onClick={() => setAvatarUrl(null)} className="-mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900">
          <RotateCcw className="h-3.5 w-3.5" /> Voltar a usar o logo do cardápio
        </button>
      ) : null}

      <div className="grid items-start gap-3 sm:grid-cols-2">
        <FormField label="Título da página" hint="Vazio = o nome da loja.">
          <Input className={inputCls} value={title} maxLength={80} placeholder="Armazém e Café Dona Luiza" onChange={(e) => setTitle(e.target.value)} />
        </FormField>
        <FormField label="Frase em destaque" hint="Aparece na cor da loja, sob o título.">
          <Input className={inputCls} value={tagline} maxLength={90} placeholder="Cafés especiais, lanches artesanais ☕" onChange={(e) => setTagline(e.target.value)} />
        </FormField>
        <FormField label="Linha de localização" hint="Vazio = o endereço cadastrado.">
          <Input className={inputCls} value={locationLine} maxLength={120} placeholder="Rua 7 de Setembro, 951 - Centro • Manoel Ribas - PR" onChange={(e) => setLocationLine(e.target.value)} />
        </FormField>
        <FormField label="Linha de modalidade e horário" hint="Vazio = os horários da loja, dia a dia.">
          <Input className={inputCls} value={infoLine} maxLength={120} placeholder="Presencial, Retirada & Delivery • Seg a Sex 9h–18h" onChange={(e) => setInfoLine(e.target.value)} />
        </FormField>
      </div>

      <div className="space-y-3">
        <p className="text-sm font-bold text-slate-900">Links</p>
        {links.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">Nenhum link. A página mostra só a foto e o nome da loja.</p> : null}
        {links.map((link, index) => (
          <div key={link.id} className="space-y-3 rounded-xl border border-slate-200 p-3">
            <div className="grid items-start gap-3 sm:grid-cols-2">
              <FormField label="Título">
                <Input className={inputCls} value={link.label} maxLength={40} placeholder="Grupo loja Manoel Ribas 💚" onChange={(e) => patch(link.id, { label: e.target.value })} />
              </FormField>
              <FormField label="Subtítulo (opcional)">
                <Input className={inputCls} value={link.hint} maxLength={60} placeholder="Entre no grupo" onChange={(e) => patch(link.id, { hint: e.target.value })} />
              </FormField>
            </div>
            <FormField label="Endereço do link" hint="Cole o link completo, ex.: https://chat.whatsapp.com/…">
              <Input className={inputCls} value={link.url} maxLength={500} inputMode="url" placeholder="https://" onChange={(e) => patch(link.id, { url: e.target.value })} />
            </FormField>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  Ícone
                  <select
                    value={link.icon}
                    onChange={(e) => patch(link.id, { icon: e.target.value as LinkIcon })}
                    className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900"
                  >
                    {LINK_ICONS.map((icon) => (
                      <option key={icon} value={icon}>
                        {LINK_ICON_LABELS[icon]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <Switch aria-label="Destacar este link" checked={link.highlight} onCheckedChange={(v) => patch(link.id, { highlight: v })} />
                  Destacar
                </label>
              </div>
              <div className="flex items-center gap-1">
                <Button type="button" variant="outline" size="icon" aria-label="Subir" disabled={index === 0} onClick={() => move(index, -1)} className="h-9 w-9 border-slate-300">
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button type="button" variant="outline" size="icon" aria-label="Descer" disabled={index === links.length - 1} onClick={() => move(index, 1)} className="h-9 w-9 border-slate-300">
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button type="button" variant="outline" size="icon" aria-label="Apagar link" onClick={() => setLinks((list) => list.filter((l) => l.id !== link.id))} className="h-9 w-9 border-slate-300 text-red-600">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        ))}
        <Button type="button" variant="outline" onClick={add} disabled={links.length >= MAX_LINKS} className="w-full border-dashed border-slate-300 text-slate-700">
          <Plus className="mr-1.5 h-4 w-4" /> Adicionar link
        </Button>
      </div>

      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-600">
          {error}
        </p>
      ) : null}
      <Button type="button" onClick={save} disabled={isPending || !dirty}>
        {isPending ? "Salvando…" : "Salvar página de links"}
      </Button>
    </section>
  );
}
