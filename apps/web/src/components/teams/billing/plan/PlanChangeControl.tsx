"use client";

import type {
  BillingInterval,
  PlanUsage,
  SelfServeTeamPlanKey,
  TeamPlanKey,
} from "@automark/shared/constants";
import type { SelfServePlanPricesDto } from "@automark/shared/dtos";
import { Presence } from "@automark/ui";
import { useState } from "react";
import { PlanActionButton } from "./PlanActionButton";
import { PlanChangeDialog } from "./PlanChangeDialog";
import { getPlanChangeIntro } from "./plan.util";

interface PlanChangeControlProps {
  canChange: boolean;
  currentPlan: TeamPlanKey;
  interval: BillingInterval;
  onConfirm: (plan: SelfServeTeamPlanKey) => Promise<boolean>;
  pending: boolean;
  periodEnd: string | null;
  prices: SelfServePlanPricesDto;
  trialing: boolean;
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
  trialing,
  usage,
}: Readonly<PlanChangeControlProps>) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {canChange ? (
        <PlanActionButton
          disabled={pending}
          hint={getPlanChangeIntro(trialing)}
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
            trialing={trialing}
            usage={usage}
          />
        ) : null}
      </Presence>
    </>
  );
}
