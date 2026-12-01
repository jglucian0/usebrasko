/** Rodapé do login, fora do card (sobre o fundo escuro): assinatura da marca e links úteis. */
export const BRASKO_SITE_URL = "https://usebrasko.com.br";
/** Canal de suporte. Troque por um link de WhatsApp/ajuda definindo NEXT_PUBLIC_SUPPORT_URL. */
export const SUPPORT_URL = process.env.NEXT_PUBLIC_SUPPORT_URL || "mailto:suporte@usebrasko.com.br";

export function LoginFooter() {
  const link = "text-zinc-400 transition hover:text-white";
  return (
    <footer className="flex flex-col items-center gap-2 text-center text-xs text-zinc-400">
      <p>Brasko &bull; Sua operação no ponto</p>
      <nav aria-label="Links úteis" className="flex items-center gap-4">
        <a href={BRASKO_SITE_URL} target="_blank" rel="noopener noreferrer" className={link}>
          Conhecer a Brasko
        </a>
        <a href={SUPPORT_URL} className={link}>
          Suporte
        </a>
      </nav>
    </footer>
  );
}
