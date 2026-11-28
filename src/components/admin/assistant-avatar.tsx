import type { AssistantIdentity } from "@/core/onboarding/assistant";
import { cn } from "@/lib/utils";

/** Rosto da assistente da loja (Malu por padrão). `<img>` simples: o avatar pode ser SVG local ou URL https do tenant. */
export function AssistantAvatar({ assistant, className }: { assistant: AssistantIdentity; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={assistant.avatarUrl} alt={assistant.name} width={48} height={48} className={cn("h-12 w-12 shrink-0 rounded-full bg-amber-100 object-cover", className)} />
  );
}
