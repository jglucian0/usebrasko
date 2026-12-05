import type { Metadata } from "next";

import { DemoStore } from "@/components/marketing/demo-store";
import { CONTAINER, SectionHeading } from "@/components/marketing/ui";
import { DEMO_STORE_PAGE } from "@/data/marketing-content";
import { platformPageMetadata } from "@/infra/platform-site/metadata";

export function generateMetadata(): Metadata {
  return platformPageMetadata("/loja-modelo", "Loja modelo ao vivo", DEMO_STORE_PAGE.subtitle);
}

export default function DemoStorePage() {
  return (
    <section className="bg-bk-alt py-16 lg:py-24">
      <div className={CONTAINER}>
        <SectionHeading as="h1" title={DEMO_STORE_PAGE.title} text={DEMO_STORE_PAGE.subtitle} />
        <div className="mt-12">
          <DemoStore />
        </div>
      </div>
    </section>
  );
}
