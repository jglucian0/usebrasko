import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/infra/db", async () => (await import("@/test/fake-db")).makeDbModule());

import { fake } from "@/test/fake-db";

import { MAX_OPEN_OFFLINE_ORDERS, openOfflineOrdersLimitError } from "./open-offline-limit";

beforeEach(() => fake.reset());

describe("openOfflineOrdersLimitError (pedido falso na entrega)", () => {
  it("abaixo do teto: libera", async () => {
    fake.handler = () => [{ n: MAX_OPEN_OFFLINE_ORDERS - 1 }];
    expect(await openOfflineOrdersLimitError("t1", "c1")).toBeNull();
  });

  it("no teto: bloqueia com mensagem para o cliente", async () => {
    fake.handler = () => [{ n: MAX_OPEN_OFFLINE_ORDERS }];
    expect(await openOfflineOrdersLimitError("t1", "c1")).toMatch(/pedidos em andamento/i);
  });

  it("consulta só a tabela de pedidos", async () => {
    fake.handler = () => [{ n: 0 }];
    await openOfflineOrdersLimitError("t1", "c1");
    expect(fake.queries[0]).toMatchObject({ kind: "select", table: "orders" });
  });
});
