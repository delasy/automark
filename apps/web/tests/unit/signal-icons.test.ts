import { describe, expect, it } from "vitest";
import { buyingEventIcons, signalKindIcons } from "../../src/components/signals/signal-icons";

describe("signal icons", () => {
  it.each([
    { icons: Object.values(signalKindIcons), name: "signal kind" },
    { icons: Object.values(buyingEventIcons), name: "buying moment" },
  ])("gives no two of them the same $name icon", ({ icons }) => {
    expect(new Set(icons).size).toBe(icons.length);
  });
});
