import { describe, expect, it } from "vitest";

import { approxDistanceFromStoreKm, estimateRoute, moveStop, orderStopsNearestFirst, stopBadge, type Stop } from "./route";

const store = { lat: -23.4139, lon: -51.9378 };
const stop = (id: string, lat: number | null, lon: number | null): Stop => ({ id, lat, lon });

describe("orderStopsNearestFirst", () => {
  it("segue o vizinho mais próximo a partir da loja", () => {
    const far = stop("far", -23.45, -51.9);
    const near = stop("near", -23.415, -51.938);
    const mid = stop("mid", -23.43, -51.92);
    expect(orderStopsNearestFirst(store, [far, near, mid]).map((s) => s.id)).toEqual(["near", "mid", "far"]);
  });

  it("recalcula a partir da última parada, não da loja", () => {
    const a = stop("a", -23.4139, -51.9);
    const b = stop("b", -23.4139, -51.89);
    const c = stop("c", -23.4139, -51.99);
    expect(orderStopsNearestFirst(store, [c, b, a]).map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("paradas sem coordenada vão ao fim, na ordem original", () => {
    const out = orderStopsNearestFirst(store, [stop("x", null, null), stop("n", -23.415, -51.938), stop("y", null, null)]);
    expect(out.map((s) => s.id)).toEqual(["n", "x", "y"]);
  });

  it("não altera o array de entrada e aceita lista vazia", () => {
    const input = [stop("a", -23.4, -51.9), stop("b", -23.41, -51.93)];
    const copy = [...input];
    orderStopsNearestFirst(store, input);
    expect(input).toEqual(copy);
    expect(orderStopsNearestFirst(store, [])).toEqual([]);
  });
});

describe("estimateRoute", () => {
  it("acumula distância e tempo por trecho", () => {
    const legs = estimateRoute(store, [stop("a", -23.4239, -51.9378), stop("b", -23.4339, -51.9378)]);
    expect(legs).toHaveLength(2);
    expect(legs[0].distanceKm).toBeGreaterThan(1);
    expect(legs[0].distanceKm).toBeLessThan(1.6);
    expect(legs[1].distanceKm).toBeGreaterThan(1);
    expect(legs[0].etaMinutes).toBeGreaterThanOrEqual(1);
    expect(legs[1].cumulativeMinutes!).toBeGreaterThan(legs[0].cumulativeMinutes!);
  });

  it("trecho sem coordenada fica sem estimativa", () => {
    const legs = estimateRoute(store, [stop("a", null, null)]);
    expect(legs[0]).toMatchObject({ id: "a", distanceKm: null, etaMinutes: null });
  });

  it("parada sem coordenada no começo não apaga a estimativa das seguintes", () => {
    const legs = estimateRoute(store, [stop("sem", null, null), stop("b", -23.4239, -51.9378)]);
    expect(legs[0].distanceKm).toBeNull();
    expect(legs[1].distanceKm).toBeGreaterThan(1);
    expect(legs[1].cumulativeMinutes).toBeGreaterThan(0);
  });
});

describe("moveStop", () => {
  it("sobe e desce uma posição", () => {
    expect(moveStop(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveStop(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
  });
  it("nos limites ou id desconhecido mantém a ordem, sem alterar a entrada", () => {
    const input = ["a", "b"];
    expect(moveStop(input, "a", -1)).toEqual(["a", "b"]);
    expect(moveStop(input, "b", 1)).toEqual(["a", "b"]);
    expect(moveStop(input, "zz", 1)).toEqual(["a", "b"]);
    expect(input).toEqual(["a", "b"]);
  });
});

describe("stopBadge e distância da loja", () => {
  it("rotula a parada", () => {
    expect(stopBadge(1)).toBe("1ª PARADA");
    expect(stopBadge(3)).toBe("3ª PARADA");
  });
  it("distância aproximada, null sem coordenada", () => {
    const km = approxDistanceFromStoreKm(store, -23.4239, -51.9378)!;
    expect(km).toBeGreaterThan(1);
    expect(km).toBeLessThan(1.6);
    expect(approxDistanceFromStoreKm(store, null, null)).toBeNull();
  });
});
