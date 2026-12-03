/* eslint-disable @next/next/no-img-element */
import { JsonLd } from "@/components/seo/json-ld";
import { buildPlatformJsonLd, PLATFORM_SEO_CONFIG } from "@/core/seo/platform";

const FEATURES = [
  { title: "Cardápio digital sem taxa por pedido", text: "Cada loja com o próprio endereço, sua marca e seu cardápio." },
  { title: "PDV e pedidos integrados", text: "Delivery, retirada e salão acompanhados no mesmo painel." },
  { title: "Pedidos no WhatsApp", text: "Atendimento e pedidos automáticos no número da sua loja." },
];

/** Página institucional mínima da raiz da plataforma; a landing comercial completa entra aqui. */
export function PlatformHome({ origin, loginUrl }: { origin: string; loginUrl: string }) {
  return (
    <main className="min-h-dvh bg-[#121417] text-slate-100">
      <JsonLd data={buildPlatformJsonLd(origin)} />
      <div className="mx-auto flex min-h-dvh max-w-4xl flex-col items-center justify-center gap-10 px-5 py-16 text-center">
        <img src="/brasko/brasko-vertical-negativo.webp" alt={PLATFORM_SEO_CONFIG.name} className="h-auto w-44" />
        <div className="space-y-4">
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Sistema de delivery, cardápio digital, PDV e pedidos no WhatsApp</h1>
          <p className="mx-auto max-w-2xl text-base text-slate-300">{PLATFORM_SEO_CONFIG.description}</p>
        </div>
        <ul className="grid w-full gap-4 text-left sm:grid-cols-3">
          {FEATURES.map((feature) => (
            <li key={feature.title} className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <h2 className="text-base font-bold text-white">{feature.title}</h2>
              <p className="mt-2 text-sm text-slate-400">{feature.text}</p>
            </li>
          ))}
        </ul>
        <a href={loginUrl} rel="nofollow" className="inline-flex h-12 items-center rounded-xl bg-[#FF5A1F] px-8 font-extrabold text-white hover:bg-[#E04812]">
          Entrar no painel
        </a>
        <footer className="flex gap-4 text-xs text-slate-500">
          <a href="/termos" className="hover:text-slate-300">Termos de Uso</a>
          <a href="/privacidade" className="hover:text-slate-300">Privacidade</a>
        </footer>
      </div>
    </main>
  );
}
