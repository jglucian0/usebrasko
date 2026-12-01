import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ session: null as null | { userId: string; tenantId: string; role: "OWNER" } }));
const spies = vi.hoisted(() => ({ searchCities: vi.fn(), locatePlace: vi.fn(), enforceRateLimit: vi.fn() }));

vi.mock("@/infra/auth/active-session", () => ({ getActiveAdminSession: async () => state.session }));
vi.mock("@/infra/address/city-search", () => ({ searchCities: spies.searchCities }));
vi.mock("@/infra/address/locate-place", () => ({ locatePlace: spies.locatePlace }));
vi.mock("@/infra/security/rate-limit", () => ({ enforceRateLimit: spies.enforceRateLimit }));

import { GET as getCities } from "./cities/route";
import { GET as getLocate } from "./locate/route";

const req = (path: string) => new NextRequest(`https://painel.brasko.com.br${path}`);

beforeEach(() => {
  state.session = null;
  Object.values(spies).forEach((fn) => fn.mockReset());
  spies.enforceRateLimit.mockResolvedValue(null);
  spies.searchCities.mockResolvedValue([]);
  spies.locatePlace.mockResolvedValue(null);
});

describe("rotas /api/admin que não dependem só do middleware", () => {
  it("cities: sem sessão devolve 401 e não consulta serviço externo nem consome limite", async () => {
    const res = await getCities(req("/api/admin/cities?q=maringa"));
    expect(res.status).toBe(401);
    expect(spies.searchCities).not.toHaveBeenCalled();
    expect(spies.enforceRateLimit).not.toHaveBeenCalled();
  });

  it("locate: sem sessão devolve 401 e não consulta serviço externo nem consome limite", async () => {
    const res = await getLocate(req("/api/admin/locate?address=rua%20x&city=maringa"));
    expect(res.status).toBe(401);
    expect(spies.locatePlace).not.toHaveBeenCalled();
    expect(spies.enforceRateLimit).not.toHaveBeenCalled();
  });

  it("com sessão as duas rotas continuam funcionando", async () => {
    state.session = { userId: "u1", tenantId: "t1", role: "OWNER" };
    expect((await getCities(req("/api/admin/cities?q=maringa"))).status).toBe(200);
    expect(spies.searchCities).toHaveBeenCalledWith("maringa");
    expect((await getLocate(req("/api/admin/locate?address=rua%20x&city=maringa"))).status).toBe(200);
    expect(spies.locatePlace).toHaveBeenCalled();
  });
});
