"use client";

import type { SelfServeTeamPlanKey, TeamPlanKey } from "@automark/shared/constants";
import { planRank } from "@automark/shared/constants";
import { Button, cn } from "@automark/ui";
import { ChatBubbleLeftRightIcon } from "@heroicons/react/24/outline";
import { CONTACT_SALES_HREF } from "../../../../lib/plan-display.util";

export type PlanCardActionEmphasis = "accent" | "quiet";

interface PlanCardActionProps {
  busy: boolean;
  busyLabel?: string;
  className?: string;
  currentPlan: TeamPlanKey | null;
  disabled: boolean;
  emphasis: PlanCardActionEmphasis;
  onSelect: (plan: SelfServeTeamPlanKey) => void;
  plan: TeamPlanKey;
  selectionLabel?: string;
}

export function PlanCardAction({
  busy,
  busyLabel,
  className,
  currentPlan,
  disabled,
  emphasis,
  onSelect,
  plan,
  selectionLabel,
}: Readonly<PlanCardActionProps>) {
  if (currentPlan !== null && plan === currentPlan) {
    return (
      <Button
        className={cn("w-full", className)}
        color="neutral"
        disabled
        size="sm"
        variant="outline"
      >
        Current plan
      </Button>
    );
  }

  if (plan === "enterprise") {
    return (
      <Button
        className={cn("w-full", className)}
        color="neutral"
        href={CONTACT_SALES_HREF}
        size="sm"
        variant="outline"
      >
        <ChatBubbleLeftRightIcon className="size-4 shrink-0" />
        Contact sales
      </Button>
    );
  }

  const accent = emphasis === "accent";

  return (
    <Button
      className={cn("w-full", className)}
      color={accent ? "primary" : "neutral"}
      disabled={disabled || busy}
      onClick={() => onSelect(plan)}
      size="sm"
      variant={accent ? "solid" : "outline"}
    >
      {busy
        ? (busyLabel ?? "Opening…")
        : (selectionLabel ??
          (currentPlan === null
            ? "Select plan"
            : planRank[plan] > planRank[currentPlan]
              ? "Upgrade"
              : "Downgrade"))}
    </Button>
  );
}
