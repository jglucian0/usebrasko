/* eslint-disable @next/next/no-img-element */
import type { ArtId } from "@/data/marketing-content";
import { DEMO_CONVERSATIONS, MALU_IMAGE } from "@/data/marketing-demo";

import { AdminDemo } from "./admin-demo";
import { BrandScreen, LoyaltyScreen, Phone, SourcesScreen, WhatsAppScreen } from "./screens";

/** Tela do sistema mostrada no topo de cada página de funcionalidade. */
export function FeatureScreen({ id }: { id: ArtId }) {
  return (
    <figure className="min-w-0">
      {id === "whatsapp" ? (
        <div className="flex items-end justify-center gap-4">
          <img src={MALU_IMAGE.src} alt={MALU_IMAGE.alt} width={MALU_IMAGE.width} height={MALU_IMAGE.height} className="hidden h-auto w-[42%] max-w-56 self-end sm:block" />
          <Phone className="w-full max-w-72">
            <WhatsAppScreen messages={DEMO_CONVERSATIONS.welcome} />
          </Phone>
        </div>
      ) : id === "cardapio" ? (
        <div className="mx-auto max-w-md">
          <BrandScreen />
        </div>
      ) : id === "pedidos" ? (
        <AdminDemo />
      ) : id === "fidelidade" ? (
        <div className="mx-auto max-w-sm">
          <LoyaltyScreen />
        </div>
      ) : (
        <SourcesScreen />
      )}
      <figcaption className="sr-only">Tela com dados fictícios</figcaption>
    </figure>
  );
}
