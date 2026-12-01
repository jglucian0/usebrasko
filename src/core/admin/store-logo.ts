import { imageBelongsToTenant, isOwnImageUrl } from "@/core/admin/avatar";

/**
 * O logo do cardápio enviado pelo painel é aceito? Vale: remover (nulo), manter o que já está salvo, ou uma imagem que
 * o próprio painel enviou ao armazenamento (pasta `logo` DESTA loja). Qualquer outro endereço é recusado, para o dono
 * não apontar o cardápio para uma imagem de fora (nem de outra loja). Regra pura.
 */
export function checkStoreLogo(input: {
  next: string | null | undefined;
  current: string | null | undefined;
  tenantId: string;
  publicBase?: string;
  extraHosts?: string;
}): string | null {
  const next = input.next ?? null;
  if (next === null || next === (input.current ?? null)) return null;
  const ok = isOwnImageUrl(next, input.publicBase, input.extraHosts) && imageBelongsToTenant(next, input.tenantId, "logo");
  return ok ? null : "Logo inválido. Envie a imagem de novo pelo botão de envio.";
}
