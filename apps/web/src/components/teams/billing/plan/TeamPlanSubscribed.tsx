"use client";

import type {
  BillingInterval,
  PlanUsage,
  SelfServeTeamPlanKey,
  TeamPlanKey,
} from "@huglead/shared/constants";
import { isSelfServePlan, planLabels, planRank } from "@huglead/shared/constants";
import type { TeamPlanDto } from "@huglead/shared/dtos";
import { Link } from "@huglead/ui";
import { toast } from "sonner";
import { useCancelPendingPlanChange } from "../../../../hooks/useCancelPendingPlanChange";
import { useChangeTeamBillingInterval } from "../../../../hooks/useChangeTeamBillingInterval";
import { useChangeTeamPlan } from "../../../../hooks/useChangeTeamPlan";
import { CONTACT_SALES_HREF } from "../../../../lib/plan-display.util";
import { BillingIntervalControl } from "./BillingIntervalControl";
import { CancelSubscriptionAction } from "./CancelSubscriptionAction";
import { CurrentPlanSummary } from "./CurrentPlanSummary";
import { PendingChangeNotice } from "./PendingChangeNotice";
import { PlanChangeControl } from "./PlanChangeControl";
import { PlanNotice } from "./PlanNotice";
import { PlanPaymentMethodControl } from "./PlanPaymentMethodControl";
import { PlanStatusNotice } from "./PlanStatusNotice";
import {
  getIntervalChangeSuccessMessage,
  getIntervalMutationErrorMessage,
  getPlanMutationErrorMessage,
  getPlanUsage,
  isActiveSubscriptionStatus,
  summarizePendingChange,
} from "./plan.util";

interface SubscribedPlanNoticesProps {
  plan: TeamPlanDto;
  selfServe: boolean;
}

function SubscribedPlanNotices({ plan, selfServe }: Readonly<SubscribedPlanNoticesProps>) {
  return (
    <>
      <PlanStatusNotice status={plan.status} />

      {plan.canManage ? null : (
        <PlanNotice tone="neutral">Only the team owner can change the plan.</PlanNotice>
      )}

      {plan.canManage && !selfServe ? (
        <PlanNotice tone="neutral">
          Enterprise plans are handled by sales.{" "}
          <Link className="underline underline-offset-2 hover:text-fg" href={CONTACT_SALES_HREF}>
            Contact sales
          </Link>{" "}
          to change the plan.
        </PlanNotice>
      ) : null}
    </>
  );
}

interface PlanChangeControlsProps {
  canChange: boolean;
  plan: TeamPlanDto;
  planKey: TeamPlanKey;
  teamId: string;
  usage: PlanUsage;
}

function PlanChangeControls({
  canChange,
  plan,
  planKey,
  teamId,
  usage,
}: Readonly<PlanChangeControlsProps>) {
  const changePlan = useChangeTeamPlan();
  const changeInterval = useChangeTeamBillingInterval();

  const handleChangePlan = async (target: SelfServeTeamPlanKey): Promise<boolean> => {
    try {
      await changePlan.mutateAsync({ plan: target, teamId });
      toast.success(
        planRank[target] > planRank[planKey]
          ? `Upgraded to ${planLabels[target]}.`
          : `Downgrade to ${planLabels[target]} scheduled for the next billing cycle.`,
      );

      return true;
    } catch (err) {
      toast.error(
        getPlanMutationErrorMessage(err, "Failed to change plan", {
          plan: target,
          usage,
        }),
      );

      return false;
    }
  };

  const handleChangeInterval = async (target: BillingInterval): Promise<boolean> => {
    try {
      await changeInterval.mutateAsync({ interval: target, teamId });
      toast.success(getIntervalChangeSuccessMessage(target, plan.currentPeriodEnd));

      return true;
    } catch (err) {
      toast.error(getIntervalMutationErrorMessage(err));

      return false;
    }
  };

  return (
    <>
      {plan.billingInterval !== null ? (
        <PlanChangeControl
          canChange={canChange}
          currentPlan={planKey}
          interval={plan.billingInterval}
          onConfirm={handleChangePlan}
          pending={changePlan.isPending || changeInterval.isPending}
          periodEnd={plan.currentPeriodEnd}
          prices={plan.prices}
          usage={usage}
        />
      ) : null}

      {isSelfServePlan(planKey) && plan.billingInterval !== null ? (
        <BillingIntervalControl
          canChange={canChange}
          interval={plan.billingInterval}
          onConfirm={handleChangeInterval}
          pending={changeInterval.isPending || changePlan.isPending}
          periodEnd={plan.currentPeriodEnd}
          plan={planKey}
          prices={plan.prices}
        />
      ) : null}
    </>
  );
}

interface TeamPlanSubscribedProps {
  plan: TeamPlanDto;
  planKey: TeamPlanKey;
  teamId: string;
}

export function TeamPlanSubscribed({ plan, planKey, teamId }: Readonly<TeamPlanSubscribedProps>) {
  const cancelPendingChange = useCancelPendingPlanChange();

  const usage = getPlanUsage(plan);
  const selfServe = isSelfServePlan(planKey);
  const pendingSummary = summarizePendingChange(plan);
  const changeScheduled = plan.pendingChange !== null;
  const hasMutableSubscription = isActiveSubscriptionStatus(plan.status);
  const canManage = plan.canManage && selfServe && hasMutableSubscription;
  const canChange = canManage && !changeScheduled;
  const canUpdatePaymentMethod =
    plan.canManage && (hasMutableSubscription || plan.status === "past_due");
  const showAccountRow = canUpdatePaymentMethod || canChange;

  const handleCancelPending = async () => {
    try {
      await cancelPendingChange.mutateAsync({ teamId });
      toast.success("Pending change canceled.");
    } catch (err) {
      toast.error(
        getPlanMutationErrorMessage(err, "Failed to cancel the pending change", {
          plan: planKey,
          usage,
        }),
      );
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <SubscribedPlanNotices plan={plan} selfServe={selfServe} />

      <CurrentPlanSummary
        actions={
          <PlanChangeControls
            canChange={canChange}
            plan={plan}
            planKey={planKey}
            teamId={teamId}
            usage={usage}
          />
        }
        plan={plan}
      >
        {pendingSummary === null ? null : (
          <PendingChangeNotice
            canManage={canManage}
            onCancel={handleCancelPending}
            pending={cancelPendingChange.isPending}
            summary={pendingSummary}
          />
        )}

        {showAccountRow ? (
          <div className="flex flex-wrap items-center justify-between gap-2 p-4">
            {canUpdatePaymentMethod ? <PlanPaymentMethodControl teamId={teamId} /> : null}

            <CancelSubscriptionAction
              canCancel={canChange}
              periodEnd={plan.currentPeriodEnd}
              planKey={planKey}
              teamId={teamId}
              usage={usage}
            />
          </div>
        ) : null}
      </CurrentPlanSummary>
    </div>
  );
}
