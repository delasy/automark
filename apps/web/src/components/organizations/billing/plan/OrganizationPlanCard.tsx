"use client";

import { ClockIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { Chip, type ChipProps, cn, Heading, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { PLAN_MONTHLY_PRICE } from "../../../../content/plan-price";
import { HumanDateText } from "../../../HumanDate";
import { Note } from "../../../Note";
import { ActivationDelayedNote } from "./ActivationDelayedNote";
import { KeepSubscriptionAction } from "./KeepSubscriptionAction";
import { OrganizationPlanFooter } from "./OrganizationPlanFooter";
import {
  PLAN_CARD_BODY_CLASS,
  PLAN_CARD_CLASS,
  PLAN_CARD_HEAD_CLASS,
  PLAN_CARD_LINE_CLASS,
} from "./plan-card.constant";
import type { SubscriptionState } from "./plan.util";
import { SubscribeAction } from "./SubscribeAction";
import { SupportLink } from "./SupportLink";

interface PlanChip {
  color: ChipProps["color"];
  label: string;
}

interface PlanCopy {
  chip?: PlanChip;
  headline: ReactNode;
  line?: ReactNode;
  note?: string;
}

interface PlanCopyInput {
  activationTimedOut: boolean;
  canManage: boolean;
  missingAddress: boolean;
  state: SubscriptionState;
}

interface PlanDateProps {
  label: string;
  value: string;
}

function PlanDate({ label, value }: Readonly<PlanDateProps>) {
  return (
    <>
      {label} <HumanDateText format="calendar" value={value} />
    </>
  );
}

function confirmingLine(activationTimedOut: boolean): ReactNode {
  return activationTimedOut ? (
    <ActivationDelayedNote />
  ) : (
    "This takes a moment. Access starts once it's confirmed."
  );
}

function endedLine(canManage: boolean, missingAddress: boolean): string {
  if (!canManage) {
    return "Access is limited until the owner subscribes again.";
  }

  return missingAddress
    ? "Add your billing address below to subscribe again."
    : `Access is limited. Subscribe again for ${PLAN_MONTHLY_PRICE}, billed today.`;
}

function unsubscribedLine(canManage: boolean, missingAddress: boolean): string {
  if (!canManage) {
    return "Only the owner can subscribe.";
  }

  return missingAddress
    ? "Add your billing address below to subscribe."
    : "Billed today, then every month until you cancel. Tax may be added.";
}

function planCopy({
  activationTimedOut,
  canManage,
  missingAddress,
  state,
}: PlanCopyInput): PlanCopy {
  switch (state.kind) {
    case "active":
      return {
        chip: { color: "success", label: "Active" },
        headline: PLAN_MONTHLY_PRICE,
        line:
          state.renewsAt === null ? undefined : (
            <PlanDate label="Renews on" value={state.renewsAt} />
          ),
      };
    case "canceling":
      return {
        chip: { color: "warning", label: "Canceled" },
        headline: <PlanDate label="Ends on" value={state.endsAt} />,
        line: PLAN_MONTHLY_PRICE,
        note: canManage ? "You keep access until then." : "Access continues until then.",
      };
    case "confirming":
      return {
        headline: "Confirming your payment",
        line: canManage ? confirmingLine(activationTimedOut) : undefined,
      };
    case "ended":
      return {
        headline: "Your subscription has ended",
        line: endedLine(canManage, missingAddress),
      };
    case "none":
      return {
        chip: { color: "neutral", label: "No subscription yet" },
        headline: PLAN_MONTHLY_PRICE,
        line: unsubscribedLine(canManage, missingAddress),
      };
    case "overdue":
      return {
        chip: { color: "danger", label: "Overdue" },
        headline: "Payment overdue",
        line:
          state.endsAt === null ? (
            PLAN_MONTHLY_PRICE
          ) : (
            <PlanDate label="Ends on" value={state.endsAt} />
          ),
        note: canManage
          ? "We couldn't charge your card. You still have access while we retry. Add a new card to keep it."
          : "The last payment failed. Access continues while we retry.",
      };
    case "paused":
      return {
        chip: { color: "neutral", label: "Access is limited" },
        headline: "Paused",
        line: canManage ? (
          <>
            Email <SupportLink /> to resume it.
          </>
        ) : undefined,
      };
  }
}

interface OrganizationPlanCardProps extends PlanCopyInput {
  onActivationPending: () => void;
  periodEnd: string | null;
  organizationId: string;
}

export function OrganizationPlanCard({
  activationTimedOut,
  canManage,
  missingAddress,
  onActivationPending,
  periodEnd,
  state,
  organizationId,
}: Readonly<OrganizationPlanCardProps>) {
  const { chip, headline, line, note } = planCopy({
    activationTimedOut,
    canManage,
    missingAddress,
    state,
  });
  const canceling = state.kind === "canceling";
  const subscribable = state.kind === "ended" || state.kind === "none";
  const live = state.kind === "active" || canceling || state.kind === "overdue";

  return (
    <div className={PLAN_CARD_CLASS}>
      <div className={PLAN_CARD_BODY_CLASS}>
        <div className={PLAN_CARD_HEAD_CLASS}>
          <Heading className="text-title tracking-heading text-balance" level={3}>
            {headline}
          </Heading>
          {chip === undefined ? null : <Chip color={chip.color}>{chip.label}</Chip>}
        </div>

        {line === undefined ? null : (
          <Text className={cn(PLAN_CARD_LINE_CLASS, "text-pretty text-fg-muted sm:text-row/5.25")}>
            {line}
          </Text>
        )}

        {canManage && subscribable ? (
          <div className="mt-4 flex flex-col self-stretch sm:items-start">
            <SubscribeAction
              disabled={missingAddress}
              onActivationPending={onActivationPending}
              organizationId={organizationId}
            />
          </div>
        ) : null}
      </div>

      {note === undefined ? null : (
        <Note
          action={
            canManage && canceling ? (
              <div className="flex flex-col max-sm:w-full">
                <KeepSubscriptionAction organizationId={organizationId} />
              </div>
            ) : undefined
          }
          className={cn(
            "gap-3.25 rounded-none px-4 py-3.5 sm:px-5.5",
            "max-sm:flex-wrap max-sm:items-start",
          )}
          icon={canceling ? ClockIcon : ExclamationTriangleIcon}
          tone={canceling ? "warning" : "danger"}
        >
          {note}
        </Note>
      )}

      {canManage && live ? (
        <OrganizationPlanFooter
          periodEnd={periodEnd}
          state={state}
          organizationId={organizationId}
        />
      ) : null}
    </div>
  );
}
