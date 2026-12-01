import { describe, expect, it } from "vitest";

import { cityLabel, mapNominatimCity, mapPhotonCity, parseCityLabel, ufOf, uniqueCities } from "./city";

describe("ufOf", () => {
  it("aceita nome do estado (com ou sem acento) e a própria sigla", () => {
    expect(ufOf("Paraná")).toBe("PR");
    expect(ufOf("parana")).toBe("PR");
    expect(ufOf("São Paulo")).toBe("SP");
    expect(ufOf("rj")).toBe("RJ");
    expect(ufOf("Distrito Federal")).toBe("DF");
  });
  it("desconhecido ou vazio é nulo", () => {
    expect(ufOf("Narnia")).toBeNull();
    expect(ufOf("")).toBeNull();
    expect(ufOf(null)).toBeNull();
  });
});

describe("rótulo da cidade", () => {
  it("monta e lê de volta", () => {
    expect(cityLabel(" Manoel Ribas ", "PR")).toBe("Manoel Ribas - PR");
    expect(parseCityLabel("Manoel Ribas - PR")).toEqual({ name: "Manoel Ribas", uf: "PR" });
    expect(parseCityLabel("Maringá, pr")).toEqual({ name: "Maringá", uf: "PR" });
  });
  it("texto sem sigla válida não é uma cidade escolhida", () => {
    expect(parseCityLabel("Manoel Ribas")).toBeNull();
    expect(parseCityLabel("Manoel Ribas - XX")).toBeNull();
  });
});

describe("mapPhotonCity (resposta real do Photon para 'Manoel Ribas')", () => {
  const municipality = {
    geometry: { coordinates: [-51.6685729, -24.5177239] as [number, number] },
    properties: { osm_type: "R", osm_id: 298021, osm_key: "place", osm_value: "municipality", type: "city", name: "Manoel Ribas", state: "Paraná", countrycode: "BR" },
  };
  it("o município vira uma sugestão com o centro e o rótulo Cidade - UF", () => {
    expect(mapPhotonCity(municipality)).toEqual({ id: "R298021", name: "Manoel Ribas", uf: "PR", label: "Manoel Ribas - PR", lat: -24.5177239, lon: -51.6685729 });
  });
  it("rua, praça e parque com o mesmo nome NÃO são cidade", () => {
    expect(mapPhotonCity({ ...municipality, properties: { ...municipality.properties, osm_key: "highway", osm_value: "residential", type: "street" } })).toBeNull();
    expect(mapPhotonCity({ ...municipality, properties: { ...municipality.properties, osm_key: "leisure", osm_value: "park", type: "other" } })).toBeNull();
  });
  it("fora do Brasil, sem estado ou sem coordenadas é descartado", () => {
    expect(mapPhotonCity({ ...municipality, properties: { ...municipality.properties, countrycode: "AR" } })).toBeNull();
    expect(mapPhotonCity({ ...municipality, properties: { ...municipality.properties, state: undefined } })).toBeNull();
    expect(mapPhotonCity({ properties: municipality.properties })).toBeNull();
  });
});

describe("mapNominatimCity (reserva)", () => {
  it("município administrativo", () => {
    expect(mapNominatimCity({ place_id: 7, lat: "-24.5177", lon: "-51.6685", addresstype: "municipality", name: "Manoel Ribas", address: { state: "Paraná", country_code: "br" } })).toMatchObject({
      name: "Manoel Ribas",
      uf: "PR",
      label: "Manoel Ribas - PR",
      lat: -24.5177,
    });
  });
  it("descarta o que não é cidade ou não é do Brasil", () => {
    expect(mapNominatimCity({ lat: "1", lon: "1", addresstype: "road", name: "Rua X", address: { state: "Paraná", country_code: "br" } })).toBeNull();
    expect(mapNominatimCity({ lat: "1", lon: "1", addresstype: "city", name: "Lima", address: { state: "Lima", country_code: "pe" } })).toBeNull();
  });
});

describe("uniqueCities", () => {
  it("tira repetidas (nome + UF, sem acento) e respeita o limite", () => {
    const a = { id: "1", name: "Maringá", uf: "PR", label: "Maringá - PR", lat: 0, lon: 0 };
    const b = { ...a, id: "2", name: "Maringa" };
    const c = { ...a, id: "3", name: "Maringá", uf: "SP", label: "Maringá - SP" };
    expect(uniqueCities([a, null, b, c]).map((x) => x.label)).toEqual(["Maringá - PR", "Maringá - SP"]);
    expect(uniqueCities([a, c], 1)).toHaveLength(1);
  });
});
