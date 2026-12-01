"use client";

import { useEffect } from "react";

import { SERVER_ERROR_COPY } from "@/core/errors/error-context";
import { ErrorScreen } from "@/components/errors/error-screen";

/**
 * Falha inesperada em uma página. Identidade Brasko, mensagem objetiva e nenhuma informação técnica na tela (o detalhe
 * vai só para o log do servidor/console; o `digest` é um código curto que o suporte consegue procurar).
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[app-error]", error.digest ?? "sem-codigo", error);
  }, [error]);

  return (
    <ErrorScreen
      {...SERVER_ERROR_COPY}
      primary={{ label: "Tentar novamente", onClick: reset }}
      secondary={{ label: "Voltar ao início", href: "/" }}
      reference={error.digest}
    />
  );
}
