import type { OrganizationPlanDto } from "@huglead/shared/dtos";
import { describe, expect, it } from "vitest";
import {
  getSubscriptionState,
  type SubscriptionState,
} from "../../src/components/organizations/billing/plan/plan.util";

const PERIOD_END = "2027-01-24T12:00:00.000Z";

const active: OrganizationPlanDto = {
  accessState: "normal",
  canManage: true,
  cancelsAt: null,
  currentPeriodEnd: PERIOD_END,
  currentPeriodStart: null,
  status: "active",
};

interface StateCase {
  activationPending?: boolean;
  expected: SubscriptionState;
  name: string;
  plan: Partial<OrganizationPlanDto>;
}

describe("getSubscriptionState", () => {
  it.each<StateCase>([
    { expected: { kind: "active", renewsAt: PERIOD_END }, name: "a renewing plan", plan: {} },
    {
      expected: { kind: "active", renewsAt: PERIOD_END },
      name: "a trialing plan like an active one",
      plan: { status: "trialing" },
    },
    {
      expected: { endsAt: PERIOD_END, kind: "canceling" },
      name: "a scheduled cancellation",
      plan: { cancelsAt: PERIOD_END },
    },
    {
      expected: { endsAt: PERIOD_END, kind: "overdue" },
      name: "an overdue payment on a plan that is also ending",
      plan: { cancelsAt: PERIOD_END, status: "past_due" },
    },
    {
      expected: { kind: "none" },
      name: "an organization that never subscribed",
      plan: { status: null },
    },
    {
      activationPending: true,
      expected: { kind: "confirming" },
      name: "a first checkout still confirming",
      plan: { status: null },
    },
    {
      activationPending: true,
      expected: { kind: "active", renewsAt: PERIOD_END },
      name: "a live plan over a leftover confirming flag",
      plan: {},
    },
  ])("reads $name", ({ activationPending = false, expected, plan }) => {
    expect(getSubscriptionState({ ...active, ...plan }, activationPending)).toEqual(expected);
  });
});
