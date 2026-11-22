import { describe, expect, it } from "vitest";

import { isProduction } from "./keep-alive-guard";

describe("isProduction", () => {
  it("é produção com NODE_ENV=production", () => {
    expect(isProduction({ NODE_ENV: "production" })).toBe(true);
  });

  it("é produção com VERCEL_ENV=production mesmo com NODE_ENV=development", () => {
    expect(isProduction({ VERCEL_ENV: "production", NODE_ENV: "development" })).toBe(true);
  });

  it("não é produção em preview, development ou env vazio", () => {
    expect(isProduction({ VERCEL_ENV: "preview", NODE_ENV: "development" })).toBe(false);
    expect(isProduction({ NODE_ENV: "development" })).toBe(false);
    expect(isProduction({})).toBe(false);
  });
});
