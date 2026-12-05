import type { ArtId } from "@/data/marketing-content";
import { DEMO_CONVERSATIONS } from "@/data/marketing-demo";

import { AdminDemo } from "./admin-demo";
import { BrandScreen, LoyaltyScreen, Phone, SourcesScreen, WhatsAppScreen } from "./screens";

/** Tela do sistema mostrada no topo de cada página de funcionalidade. */
export function FeatureScreen({ id }: { id: ArtId }) {
  return (
    <figure className="min-w-0">
      {id === "whatsapp" ? (
        <Phone className="mx-auto w-full max-w-72">
          <WhatsAppScreen messages={DEMO_CONVERSATIONS.welcome} />
        </Phone>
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
