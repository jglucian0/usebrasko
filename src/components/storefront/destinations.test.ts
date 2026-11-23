import { describe, expect, it } from "vitest";

import { matchDestinations } from "./destinations";

const ids = (list: Array<{ id: string }>) => list.map((d) => d.id);

describe("matchDestinations", () => {
  it("combo com dois lanches diferentes devolve os dois destinos, na ordem da descrição", () => {
    const found = matchDestinations(
      "Combos",
      "Los Favoritos + 2 Batata + 2 Coca-Cola",
      "1 burger levemente apimentado Cidade do México e 1 delicioso burger Asiático Tokyo, acompanhados de 2 porções",
    );
    expect(ids(found)).toEqual(["mexico", "tokyo"]);
  });

  it("Conessione Eua > Italia conta Cremona e Saint Louis", () => {
    const found = matchDestinations(
      "Combos",
      "Conessione Eua > Italia + 2 Batata + 2 Coca-Cola",
      "o suculento Burguer Cremona com toque agridoce, o clássico Burguer Americano Saint Louis e acompanhados de 2 porções",
    );
    expect(ids(found).sort()).toEqual(["cremona", "st-louis"]);
  });

  it("combo de um lanche só continua com um destino", () => {
    const found = matchDestinations("Combos", "Tokyo + Batata + Coca-Cola 350ml", "Nosso Delicioso Tokyo agora na versão Combo");
    expect(ids(found)).toEqual(["tokyo"]);
  });

  it("fora da categoria de combos só vale o destino principal (descrição não conta)", () => {
    const found = matchDestinations("Hambúrgueres", "Tokyo", "inspirado no Cidade do México");
    expect(ids(found)).toEqual(["tokyo"]);
  });

  it("produto sem destino devolve lista vazia", () => {
    expect(matchDestinations("Bebidas", "Coca-Cola 350 ml", "gelada")).toEqual([]);
  });
});
