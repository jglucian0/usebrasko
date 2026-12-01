"use client";

import { useEffect } from "react";

import { SERVER_ERROR_COPY } from "@/core/errors/error-context";

/**
 * Último recurso: falha no próprio layout raiz. Esta página SUBSTITUI o layout (inclusive o CSS global e as fontes),
 * então usa estilos inline e a pilha de fontes do sistema, com a mesma identidade da Brasko (grafite + brasa).
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[global-error]", error.digest ?? "sem-codigo", error);
  }, [error]);

  const font = "'Plus Jakarta Sans', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  return (
    <html lang="pt-BR">
      <body style={{ margin: 0, minHeight: "100dvh", background: "#121417", fontFamily: font }}>
        <main style={{ display: "flex", minHeight: "100dvh", alignItems: "center", justifyContent: "center", padding: "32px 16px", boxSizing: "border-box" }}>
          <section
            style={{ width: "100%", maxWidth: 440, boxSizing: "border-box", background: "#FFFFFF", borderRadius: 16, padding: 24, textAlign: "center", color: "#0F172A", boxShadow: "0 25px 50px -12px rgba(0,0,0,0.5)" }}
          >
            <img src="/brasko/brasko-horizontal-principal.webp" alt="Brasko" width={2400} height={487} style={{ height: 36, width: "auto" }} />
            <p style={{ margin: "12px 0 0" }}>
              <span style={{ display: "inline-block", border: "1px solid #E2E8F0", background: "#F8FAFC", borderRadius: 999, padding: "2px 12px", fontSize: 11, fontWeight: 600, letterSpacing: "0.05em", color: "#64748B" }}>
                {SERVER_ERROR_COPY.code}
              </span>
            </p>
            <h1 style={{ margin: "16px 0 8px", fontSize: 24, fontWeight: 800 }}>{SERVER_ERROR_COPY.title}</h1>
            <p style={{ margin: 0, fontSize: 14, color: "#475569" }}>{SERVER_ERROR_COPY.message}</p>
            <button
              type="button"
              onClick={reset}
              style={{ marginTop: 20, width: "100%", height: 44, border: 0, borderRadius: 12, background: "#FF5A1F", color: "#FFFFFF", fontSize: 16, fontWeight: 700, fontFamily: font, cursor: "pointer" }}
            >
              Tentar novamente
            </button>
            <a href="/" style={{ display: "block", marginTop: 12, fontSize: 14, fontWeight: 600, color: "#64748B", textDecoration: "none" }}>
              Voltar ao início
            </a>
            {error.digest ? <p style={{ margin: "16px 0 0", fontSize: 11, color: "#94A3B8" }}>Código de suporte: {error.digest}</p> : null}
          </section>
        </main>
      </body>
    </html>
  );
}
