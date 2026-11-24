import { describe, expect, it } from "vitest";

import { canCancel, canTransition, getAllowedTransitions, getNextStatus, getProgressSteps, isTerminalStatus } from "./state-machine";

describe("state-machine", () => {
  it("fluxo de entrega e de retirada", () => {
    expect(getProgressSteps("DELIVERY")).toEqual(["RECEIVED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
    expect(getProgressSteps("PICKUP")).toEqual(["RECEIVED", "PREPARING", "READY_FOR_PICKUP", "DELIVERED"]);
    expect(getNextStatus("PREPARING", "DELIVERY")).toBe("OUT_FOR_DELIVERY");
    expect(getNextStatus("PREPARING", "PICKUP")).toBe("READY_FOR_PICKUP");
    expect(getNextStatus("AWAITING_PAYMENT", "PICKUP")).toBe("RECEIVED");
  });

  it("estados terminais não têm transição", () => {
    expect(isTerminalStatus("DELIVERED")).toBe(true);
    expect(isTerminalStatus("CANCELED")).toBe(true);
    expect(getAllowedTransitions("DELIVERED", "DELIVERY")).toEqual([]);
    expect(getNextStatus("CANCELED", "DELIVERY")).toBeNull();
  });

  it("só avança um passo ou cancela", () => {
    expect(getAllowedTransitions("RECEIVED", "DELIVERY")).toEqual(["PREPARING", "CANCELED"]);
    expect(canTransition("RECEIVED", "DELIVERED", "DELIVERY")).toBe(false);
    expect(canTransition("RECEIVED", "PREPARING", "DELIVERY")).toBe(true);
    expect(canCancel("OUT_FOR_DELIVERY", "DELIVERY")).toBe(true);
    expect(canCancel("DELIVERED", "DELIVERY")).toBe(false);
  });
});
