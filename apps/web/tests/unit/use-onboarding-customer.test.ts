// @vitest-environment happy-dom
import type { ProductDto } from "@huglead/shared/dtos";
import { act, createElement, StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  useOnboardingCustomer,
  type OnboardingCustomer,
} from "../../src/hooks/useOnboardingCustomer";
import { mount, unmountAll } from "../support/dom";
import { createProductApi, ORGANIZATION_ID, useStoredProduct } from "../support/product-api";
import { productFixture } from "../support/product-fixture";

vi.mock("../../src/env/client", () => ({
  clientEnv: { NEXT_PUBLIC_API_URL: "https://api.huglead.test" },
}));

const READY = productFixture({ onboardingStep: "customer", status: "ready" });
const BUILDING: ProductDto = { ...READY, status: "building" };
const START = "POST customer";
const STOP = "POST manual";
const SAVE_STEP = "PUT onboarding-step";

const onFillIn = vi.fn<() => void>();

let customer: OnboardingCustomer;

interface ScreenProps {
  isAskedFor: boolean;
}

function Screen({ isAskedFor }: Readonly<ScreenProps>) {
  customer = useOnboardingCustomer({
    isAskedFor,
    onFillIn,
    organizationId: ORGANIZATION_ID,
    product: useStoredProduct(),
  });

  return null;
}

async function openScreen(
  product: ProductDto,
  answers: Parameters<typeof createProductApi>[1],
  isAskedFor = true,
) {
  const api = createProductApi(product, answers);

  mount(
    createElement(
      StrictMode,
      null,
      createElement(api.Provider, null, createElement(Screen, { isAskedFor })),
    ),
  );
  await settle();

  return api;
}

function settle(run: () => void = () => undefined): Promise<void> {
  return act(async () => {
    run();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

function started(): Promise<unknown> {
  return Promise.resolve({ product: BUILDING, status: "started" });
}

function refused(reason: string): () => Promise<unknown> {
  return () => Promise.resolve({ reason, status: "refused" });
}

const LEAVES = {
  [SAVE_STEP]: () => Promise.resolve({ step: "titles" }),
  [STOP]: () => Promise.resolve(READY),
};

afterEach(() => {
  unmountAll();
  onFillIn.mockReset();
});

describe("useOnboardingCustomer", () => {
  it("starts the job once, although React runs its effects twice", async () => {
    const api = await openScreen(READY, { [START]: started });

    expect(api.names()).toEqual([START]);
    expect(customer.problem).toBeNull();
  });

  it("starts nothing by itself when the person did not ask for it", async () => {
    const api = await openScreen(READY, { [START]: started }, false);

    expect(api.names()).toEqual([]);
    expect(customer.problem).toBe("failed");

    await settle(() => customer.retry());

    expect(api.names()).toEqual([START]);
    expect(customer.problem).toBeNull();
  });

  it("follows a job it finds running, and says so when that one fails", async () => {
    const api = await openScreen(BUILDING, { [START]: started });
    expect(customer.problem).toBeNull();

    await api.store(READY);

    expect(customer.problem).toBe("failed");
    expect(api.names()).toEqual([]);

    await settle(() => customer.retry());

    expect(api.names()).toEqual([START]);
    expect(customer.problem).toBeNull();
  });

  it("says when a job it started has failed", async () => {
    const api = await openScreen(READY, { [START]: started });
    expect(api.names()).toEqual([START]);

    await api.store(BUILDING);
    await api.store(READY);

    expect(customer.problem).toBe("failed");
  });

  it.each([
    ["limit_reached", "limit_reached"],
    ["not_allowed", "not_allowed"],
    ["not_ready", "failed"],
  ])("explains a refusal for %s as %s", async (reason, problem) => {
    await openScreen(READY, { [START]: refused(reason) });

    expect(customer.problem).toBe(problem);
  });

  it("offers another try when the request itself fails", async () => {
    const api = await openScreen(READY, {});

    expect(customer.problem).toBe("failed");
    expect(api.names()).toEqual([START]);
  });

  it("stops the job that is still being started before it saves the next step", async () => {
    let answerStart: (value: unknown) => void = () => undefined;
    const api = await openScreen(READY, {
      ...LEAVES,
      [START]: () => new Promise((resolve) => (answerStart = resolve)),
    });
    expect(api.names()).toEqual([START]);

    let hasLeft: Promise<void> = Promise.resolve();
    await settle(() => {
      hasLeft = customer.fillInYourself();
    });
    expect(customer.isChoosing).toBe(true);
    expect(api.names()).toEqual([START]);

    await act(async () => {
      answerStart(await started());
      await hasLeft;
    });

    expect(api.names()).toEqual([START, STOP, SAVE_STEP]);
    expect(api.calls.at(-1)?.body).toEqual({ seen: "customer", step: "titles" });
    expect(onFillIn).toHaveBeenCalledOnce();
    expect(customer.problem).toBeNull();
  });

  it("lets the person leave after a refusal without showing another state on the way", async () => {
    const api = await openScreen(READY, { ...LEAVES, [START]: refused("limit_reached") });
    expect(customer.problem).toBe("limit_reached");

    await act(() => customer.fillInYourself());

    expect(api.names()).toEqual([START, STOP, SAVE_STEP]);
    expect(customer.problem).toBe("limit_reached");
    expect(customer.isChoosing).toBe(true);
  });

  it("stays usable when leaving fails", async () => {
    await openScreen(READY, { [START]: refused("limit_reached") });
    expect(customer.problem).toBe("limit_reached");

    await act(() => customer.fillInYourself());

    expect(onFillIn).not.toHaveBeenCalled();
    expect(customer.isChoosing).toBe(false);
    expect(customer.problem).toBe("limit_reached");
  });
});
