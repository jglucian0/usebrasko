import { describe, expect, it } from "vitest";

import { cancelBlockedReason } from "./cancel-policy";

describe("cancelBlockedReason (cancelar pedido já pago online)", () => {
  it("pedido sem pagamento online confirmado: qualquer operador cancela", () => {
    expect(cancelBlockedReason("KITCHEN", false)).toBeNull();
    expect(cancelBlockedReason("OWNER", false)).toBeNull();
  });

  it("pedido já pago online: só o proprietário cancela (exige estorno)", () => {
    expect(cancelBlockedReason("OWNER", true)).toBeNull();
    expect(cancelBlockedReason("KITCHEN", true)).toMatch(/proprietário/i);
  });
});
