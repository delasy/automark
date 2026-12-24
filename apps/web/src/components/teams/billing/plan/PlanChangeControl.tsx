"use client";

import type {
  BillingInterval,
  PlanUsage,
  SelfServeTeamPlanKey,
  TeamPlanKey,
} from "@huglead/shared/constants";
import type { SelfServePlanPricesDto } from "@huglead/shared/dtos";
import { Presence } from "@huglead/ui";
import { useState } from "react";
import { PlanActionButton } from "./PlanActionButton";
import { PlanChangeDialog } from "./PlanChangeDialog";
import { planChangeIntro } from "./plan.util";

interface PlanChangeControlProps {
  canChange: boolean;
  currentPlan: TeamPlanKey;
  interval: BillingInterval;
  onConfirm: (plan: SelfServeTeamPlanKey) => Promise<boolean>;
  pending: boolean;
  periodEnd: string | null;
  prices: SelfServePlanPricesDto;
  usage: PlanUsage;
}

export function PlanChangeControl({
  canChange,
  currentPlan,
  interval,
  onConfirm,
  pending,
  periodEnd,
  prices,
  usage,
}: Readonly<PlanChangeControlProps>) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {canChange ? (
        <PlanActionButton
          disabled={pending}
          hint={planChangeIntro}
          onAction={() => setOpen(true)}
          primary
        >
          Change plan
        </PlanActionButton>
      ) : null}

      <Presence>
        {open ? (
          <PlanChangeDialog
            currentPlan={currentPlan}
            interval={interval}
            onClose={() => setOpen(false)}
            onConfirm={onConfirm}
            pending={pending}
            periodEnd={periodEnd}
            prices={prices}
            usage={usage}
          />
        ) : null}
      </Presence>
    </>
  );
}
