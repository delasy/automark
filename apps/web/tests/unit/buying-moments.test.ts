import { defaultTrackedEvents } from "@huglead/shared/constants";
import { ProductSchema } from "@huglead/shared/dtos";
import { describe, expect, it } from "vitest";
import { buyingEvents, toggledEvent } from "../../src/lib/buying-moments";

describe("buying moments", () => {
  it("offers every event the api can store, once", () => {
    const { options } = ProductSchema.shape.trackedEvents.element;

    expect([...buyingEvents].sort()).toEqual([...options].sort());
  });

  it("switches one event and keeps the order of the list", () => {
    expect(toggledEvent(defaultTrackedEvents, "funding")).toEqual([]);
    expect(toggledEvent(["job_opening"], "funding")).toEqual(["funding", "job_opening"]);
    expect(toggledEvent(["funding", "job_opening"], "job_opening")).toEqual(["funding"]);
  });
});
