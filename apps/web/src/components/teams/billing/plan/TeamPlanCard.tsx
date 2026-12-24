"use client";

import { emails } from "@huglead/shared/constants";
import { cn, Heading, Link, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { PLAN_MONTHLY_PRICE } from "../../../../content/plan-price";
import { HumanDateText } from "../../../HumanDate";
import { PLAN_CARD_CLASS } from "./plan-card.constant";
import type { SubscriptionState } from "./plan.util";

function SupportLink() {
  return (
    <Link className="underline underline-offset-2 hover:text-fg" href={`mailto:${emails.support}`}>
      {emails.support}
    </Link>
  );
}

interface TeamPlanStateProps {
  state: SubscriptionState;
}

function TeamPlanHeadline({ state }: Readonly<TeamPlanStateProps>) {
  switch (state.kind) {
    case "active":
      return state.renewsAt === null ? (
        PLAN_MONTHLY_PRICE
      ) : (
        <>
          {PLAN_MONTHLY_PRICE} · renews on{" "}
          <HumanDateText format="calendar" value={state.renewsAt} />
        </>
      );
    case "canceling":
      return (
        <>
          Ends on <HumanDateText format="calendar" value={state.endsAt} />
        </>
      );
    case "confirming":
      return "Confirming your payment";
    case "ended":
      return "Your subscription has ended";
    case "none":
      return `No subscription yet · ${PLAN_MONTHLY_PRICE}`;
    case "overdue":
      return state.endsAt === null ? (
        "Payment overdue"
      ) : (
        <>
          Payment overdue · ends on <HumanDateText format="calendar" value={state.endsAt} />
        </>
      );
    case "paused":
      return "Paused · access is limited";
  }
}

interface TeamPlanDetailProps extends TeamPlanStateProps {
  activationTimedOut: boolean;
  canManage: boolean;
  missingAddress: boolean;
}

function ViewerDetail({ state }: Readonly<TeamPlanStateProps>) {
  switch (state.kind) {
    case "canceling":
      return "Access continues until then.";
    case "ended":
      return "Access is limited until the owner subscribes again.";
    case "none":
      return "Only the owner can subscribe.";
    case "overdue":
      return "The last payment failed. Access continues while we retry.";
    case "active":
    case "confirming":
    case "paused":
      return null;
  }
}

function TeamPlanDetail({
  activationTimedOut,
  canManage,
  missingAddress,
  state,
}: Readonly<TeamPlanDetailProps>) {
  if (!canManage) {
    return <ViewerDetail state={state} />;
  }

  switch (state.kind) {
    case "active":
      return null;
    case "canceling":
      return "You keep access until then.";
    case "confirming":
      return activationTimedOut ? (
        <>
          This is taking longer than usual. We&apos;ll keep checking. If nothing changes, email{" "}
          <SupportLink />.
        </>
      ) : (
        "This takes a moment. Access starts once it's confirmed."
      );
    case "ended":
      return missingAddress
        ? "Add your billing address below to subscribe again."
        : `Access is limited. Subscribe again for ${PLAN_MONTHLY_PRICE}, billed today.`;
    case "none":
      return missingAddress
        ? "Add your billing address below to subscribe."
        : "Billed today, then every month until you cancel. Tax may be added.";
    case "overdue":
      return "We couldn't charge your card. You still have access while we retry. Add a new card to keep it.";
    case "paused":
      return (
        <>
          Email <SupportLink /> to resume it.
        </>
      );
  }
}

interface TeamPlanCardProps extends TeamPlanDetailProps {
  actions: ReactNode;
}

export function TeamPlanCard({
  actions,
  activationTimedOut,
  canManage,
  missingAddress,
  state,
}: Readonly<TeamPlanCardProps>) {
  return (
    <div className={PLAN_CARD_CLASS}>
      <div className="flex flex-col gap-1.5">
        <Heading className="text-balance" level={3}>
          <TeamPlanHeadline state={state} />
        </Heading>

        <Text className="text-sm text-pretty text-fg-muted empty:hidden">
          <TeamPlanDetail
            activationTimedOut={activationTimedOut}
            canManage={canManage}
            missingAddress={missingAddress}
            state={state}
          />
        </Text>
      </div>

      <div
        className={cn(
          "flex flex-col items-start gap-2 empty:hidden",
          "sm:flex-row sm:flex-wrap sm:items-center",
        )}
      >
        {actions}
      </div>
    </div>
  );
}
