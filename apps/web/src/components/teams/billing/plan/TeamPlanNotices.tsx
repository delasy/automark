"use client";

import type { TeamPlanDto } from "@huglead/shared/dtos";
import { CurrentPlanSummary } from "./CurrentPlanSummary";
import { PlanNotice } from "./PlanNotice";
import { billingAddressRequiredMessage } from "./plan.util";

interface TeamPlanNoticesProps {
  activationPending: boolean;
  activationTimedOut: boolean;
  confirmingCheckout: boolean;
  missingAddress: boolean;
  plan: TeamPlanDto;
  readOnly: boolean;
}

const reactivationBillingTerms = "Reactivating bills the plan at once.";

interface ActivationTimedOutNoticeProps {
  reactivation: boolean;
}

function ActivationTimedOutNotice({ reactivation }: Readonly<ActivationTimedOutNoticeProps>) {
  return (
    <PlanNotice tone="danger">
      Confirmation is taking longer than expected. This page keeps checking and shows the
      subscription once it is confirmed. Contact support if it stays like this.
      {reactivation ? ` ${reactivationBillingTerms}` : null}
    </PlanNotice>
  );
}

interface CanceledPlanNoticesProps {
  activationPending: boolean;
  plan: TeamPlanDto;
}

function CanceledPlanNotices({ activationPending, plan }: Readonly<CanceledPlanNoticesProps>) {
  return (
    <>
      {activationPending ? null : (
        <PlanNotice tone="danger">
          This subscription is canceled and team access is restricted. Choose a plan below to
          reactivate it. {reactivationBillingTerms}
        </PlanNotice>
      )}
      <CurrentPlanSummary plan={plan} />
    </>
  );
}

export function TeamPlanNotices({
  activationPending,
  activationTimedOut,
  confirmingCheckout,
  missingAddress,
  plan,
  readOnly,
}: Readonly<TeamPlanNoticesProps>) {
  const canceled = plan.status === "canceled";

  return (
    <>
      {readOnly ? (
        <PlanNotice tone="neutral">Only the team owner can change the plan.</PlanNotice>
      ) : null}

      {!readOnly && missingAddress ? (
        <PlanNotice tone="danger">{billingAddressRequiredMessage}</PlanNotice>
      ) : null}

      {confirmingCheckout ? (
        <PlanNotice tone="neutral">
          Checkout is complete. Team access resumes once the subscription is confirmed.
        </PlanNotice>
      ) : null}

      {activationTimedOut ? <ActivationTimedOutNotice reactivation={canceled} /> : null}

      {canceled ? <CanceledPlanNotices activationPending={activationPending} plan={plan} /> : null}
    </>
  );
}
