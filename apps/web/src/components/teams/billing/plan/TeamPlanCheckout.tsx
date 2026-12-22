"use client";

import {
  type BillingInterval,
  type SelfServeTeamPlanKey,
  selfServePlanKeys,
} from "@automark/shared/constants";
import type { BillingDto, TeamPlanDto } from "@automark/shared/dtos";
import { Presence, Text } from "@automark/ui";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { useInvalidateTeamPlan, useTeamPlanCheckout } from "../../../../hooks/useTeamPlanCheckout";
import { BillingIntervalToggle } from "../../../plans/BillingIntervalToggle";
import { PlanCheckoutDialog } from "./PlanCheckoutDialog";
import { PlanCheckoutList } from "./PlanCheckoutList";
import { PlanEnterpriseRow } from "./PlanEnterpriseRow";
import { TeamPlanNotices } from "./TeamPlanNotices";
import {
  billingAddressRequiredMessage,
  getPlanCheckoutErrorMessage,
  getPlanCheckoutOffer,
  getPlanUsage,
  isBillingAddressRequiredError,
  planOfferCopy,
} from "./plan.util";

interface TeamPlanCheckoutProps {
  activationPending: boolean;
  activationTimedOut: boolean;
  billing: BillingDto | undefined;
  onActivationPending: () => void;
  plan: TeamPlanDto;
  teamId: string;
}

interface PendingPlanCheckout {
  interval: BillingInterval;
  plan: SelfServeTeamPlanKey;
  transactionId: string;
}

export function TeamPlanCheckout({
  activationPending,
  activationTimedOut,
  billing,
  onActivationPending,
  plan,
  teamId,
}: Readonly<TeamPlanCheckoutProps>) {
  const checkout = useTeamPlanCheckout();
  const invalidateTeamPlan = useInvalidateTeamPlan(teamId);
  const [pending, setPending] = useState<PendingPlanCheckout | null>(null);
  const [addressRequired, setAddressRequired] = useState(false);
  const [starting, setStarting] = useState<SelfServeTeamPlanKey | null>(null);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("month");

  const usage = useMemo(() => getPlanUsage(plan), [plan]);

  const handleSelect = useCallback(
    (selected: SelfServeTeamPlanKey) => {
      setAddressRequired(false);
      setStarting(selected);

      checkout
        .mutateAsync({ interval: billingInterval, plan: selected, teamId })
        .then((result) => {
          setPending({
            interval: billingInterval,
            plan: selected,
            transactionId: result.transactionId,
          });
          setStarting(null);
        })
        .catch((err: unknown) => {
          setStarting(null);

          if (isBillingAddressRequiredError(err)) {
            setAddressRequired(true);
            toast.error(billingAddressRequiredMessage);
            return;
          }

          toast.error(getPlanCheckoutErrorMessage(err, selected, usage));
        });
    },
    [billingInterval, checkout, teamId, usage],
  );

  const handleCancel = useCallback(() => {
    setPending(null);
  }, []);

  const handleCompleted = useCallback(() => {
    setPending(null);
    onActivationPending();

    toast.success("Checkout complete. Confirming your subscription.");
    invalidateTeamPlan();
  }, [invalidateTeamPlan, onActivationPending]);

  const confirmingCheckout = activationPending && !activationTimedOut;
  const readOnly = !plan.canManage;
  const missingAddress = addressRequired || billing?.address == null;
  const offer = getPlanCheckoutOffer(plan.trialEligible);
  const offerCopy = planOfferCopy[offer];

  return (
    <div className="flex flex-col gap-4">
      <TeamPlanNotices
        activationPending={activationPending}
        activationTimedOut={activationTimedOut}
        confirmingCheckout={confirmingCheckout}
        missingAddress={missingAddress}
        offer={offer}
        plan={plan}
        readOnly={readOnly}
      />

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Text className="min-w-0 text-sm text-fg-muted">{offerCopy.intro}</Text>
          <BillingIntervalToggle
            disabled={starting !== null || confirmingCheckout}
            onChange={setBillingInterval}
            value={billingInterval}
          />
        </div>

        <PlanCheckoutList
          busyPlan={starting}
          disabled={readOnly || missingAddress || starting !== null || confirmingCheckout}
          interval={billingInterval}
          onSelect={handleSelect}
          plans={selfServePlanKeys}
          prices={plan.prices}
          selectedPlan={pending?.plan ?? null}
          selectionLabel={offerCopy.selectionLabel}
          usage={usage}
        />
        <PlanEnterpriseRow />
      </div>

      <Presence>
        {pending === null ? null : (
          <PlanCheckoutDialog
            interval={pending.interval}
            offer={offer}
            onCancel={handleCancel}
            onCompleted={handleCompleted}
            plan={pending.plan}
            prices={plan.prices}
            transactionId={pending.transactionId}
          />
        )}
      </Presence>
    </div>
  );
}
