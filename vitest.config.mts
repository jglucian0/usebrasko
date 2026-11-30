import path from "node:path";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  /* Componentes .tsx testados com renderToStaticMarkup usam o runtime JSX automático (como o Next). */
  esbuild: { jsx: "automatic" },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
