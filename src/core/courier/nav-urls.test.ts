import { describe, expect, it } from "vitest";

import { googleMapsRouteUrl, wazeStopUrl, type NavPoint } from "./nav-urls";

const store: NavPoint = { lat: -23.4139, lon: -51.9378 };
const p = (lat: number, lon: number): NavPoint => ({ lat, lon });

describe("googleMapsRouteUrl", () => {
  it("monta origem, destino e waypoints na ordem", () => {
    const url = new URL(googleMapsRouteUrl(store, [p(-23.1, -51.1), p(-23.2, -51.2), p(-23.3, -51.3)])!);
    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
    expect(url.searchParams.get("api")).toBe("1");
    expect(url.searchParams.get("origin")).toBe("-23.4139,-51.9378");
    expect(url.searchParams.get("destination")).toBe("-23.3,-51.3");
    expect(url.searchParams.get("waypoints")).toBe("-23.1,-51.1|-23.2,-51.2");
    expect(url.searchParams.get("travelmode")).toBe("driving");
  });

  it("uma parada só não leva waypoints", () => {
    const url = new URL(googleMapsRouteUrl(store, [p(-23.1, -51.1)])!);
    expect(url.searchParams.has("waypoints")).toBe(false);
    expect(url.searchParams.get("destination")).toBe("-23.1,-51.1");
  });

  it("sem paradas devolve null", () => {
    expect(googleMapsRouteUrl(store, [])).toBeNull();
  });

  it("respeita o limite de 9 waypoints do Google", () => {
    const stops = Array.from({ length: 12 }, (_, i) => p(-23 - i / 100, -51));
    const url = new URL(googleMapsRouteUrl(store, stops)!);
    expect(url.searchParams.get("waypoints")!.split("|")).toHaveLength(9);
    expect(url.searchParams.get("destination")).toBe("-23.09,-51");
  });
});

describe("googleMapsRouteUrl com paradas sem coordenada", () => {
  it("usa o endereço escrito no lugar do ponto, mantendo a ordem", () => {
    const url = new URL(googleMapsRouteUrl(store, [p(-23.1, -51.1), "Rua A, 10, Maringá, PR", p(-23.3, -51.3)])!);
    expect(url.searchParams.get("waypoints")).toBe("-23.1,-51.1|Rua A, 10, Maringá, PR");
    expect(url.searchParams.get("destination")).toBe("-23.3,-51.3");
  });
  it("destino pode ser endereço", () => {
    const url = new URL(googleMapsRouteUrl(store, [p(-23.1, -51.1), "Rua B, 5"])!);
    expect(url.searchParams.get("destination")).toBe("Rua B, 5");
  });
});

describe("wazeStopUrl", () => {
  it("usa coordenadas quando existem", () => {
    expect(wazeStopUrl({ lat: -23.5, lon: -51.4 }, "Rua A, 10")).toBe("https://waze.com/ul?ll=-23.5,-51.4&navigate=yes");
  });
  it("cai para busca por endereço", () => {
    expect(wazeStopUrl(null, "Rua A, 10")).toBe("https://waze.com/ul?q=Rua%20A%2C%2010&navigate=yes");
  });
  it("sem nada devolve null", () => {
    expect(wazeStopUrl(null, null)).toBeNull();
  });
});

describe("rota completa com X paradas (aba Minhas)", () => {
  it("loja como origem, paradas intermediárias ordenadas e última como destino", () => {
    const ordered = [p(-23.1, -51.1), p(-23.2, -51.2), p(-23.3, -51.3), p(-23.4, -51.4)];
    const url = new URL(googleMapsRouteUrl(store, ordered)!);
    expect(url.searchParams.get("origin")).toBe("-23.4139,-51.9378");
    expect(url.searchParams.get("waypoints")!.split("|")).toEqual(["-23.1,-51.1", "-23.2,-51.2", "-23.3,-51.3"]);
    expect(url.searchParams.get("destination")).toBe("-23.4,-51.4");
  });
});
