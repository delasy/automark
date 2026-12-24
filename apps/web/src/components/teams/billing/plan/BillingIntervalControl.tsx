"use client";

import type { BillingInterval, SelfServeTeamPlanKey } from "@huglead/shared/constants";
import type { SelfServePlanPricesDto } from "@huglead/shared/dtos";
import type { ButtonStatus } from "@huglead/ui";
import { Presence } from "@huglead/ui";
import { useState } from "react";
import { useAfterDone } from "../../../../hooks/useAfterDone";
import { billingIntervalLabels } from "../../../../lib/plan-display.util";
import { DIALOG_WIDTH_WIDE } from "../../../dialog-width";
import { ConfirmDialog } from "../../members/ConfirmDialog";
import { PlanActionButton } from "./PlanActionButton";
import {
  getIntervalChangeConfirmCopy,
  getIntervalChangeCopy,
  getIntervalChangeTarget,
  type PlanConfirmCopy,
  resolveSelfServePlanPrice,
} from "./plan.util";

interface BillingIntervalControlProps {
  canChange: boolean;
  interval: BillingInterval;
  onConfirm: (interval: BillingInterval) => Promise<boolean>;
  pending: boolean;
  periodEnd: string | null;
  plan: SelfServeTeamPlanKey;
  prices: SelfServePlanPricesDto;
  trialing: boolean;
}

export function BillingIntervalControl({
  canChange,
  interval,
  onConfirm,
  pending,
  periodEnd,
  plan,
  prices,
  trialing,
}: Readonly<BillingIntervalControlProps>) {
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<ButtonStatus>("idle");
  const [heldCopy, setHeldCopy] = useState<PlanConfirmCopy | null>(null);

  const context = { interval, periodEnd, plan, prices, trialing };
  const target = getIntervalChangeTarget(interval);
  const cycleCopy = getIntervalChangeCopy(context);
  const copy = heldCopy ?? getIntervalChangeConfirmCopy(context);
  const unavailable = resolveSelfServePlanPrice(plan, prices, target) === null;

  const handleClose = () => {
    if (!pending) {
      setConfirming(false);
    }
  };

  const { afterDone } = useAfterDone(() => setConfirming(false));

  const handleOpen = () => {
    setStatus("idle");
    setHeldCopy(null);
    setConfirming(true);
  };

  const handleConfirm = () => {
    if (status === "pending") {
      return;
    }

    setStatus("pending");
    setHeldCopy(copy);
    void onConfirm(target).then((accepted) => {
      setStatus(accepted ? "success" : "error");

      if (accepted) {
        afterDone();
      } else {
        setHeldCopy(null);
      }
    });
  };

  return (
    <>
      {canChange ? (
        <PlanActionButton
          badge={cycleCopy.actionBadge}
          disabled={pending || unavailable}
          hint={
            unavailable
              ? `${billingIntervalLabels[target]} billing is unavailable right now. Try again later.`
              : cycleCopy.description
          }
          onAction={handleOpen}
        >
          {cycleCopy.actionLabel}
        </PlanActionButton>
      ) : null}

      <Presence>
        {confirming ? (
          <ConfirmDialog
            confirmLabel={copy.confirmLabel}
            description={copy.description}
            doneLabel={copy.doneLabel}
            failedLabel={copy.failedLabel}
            onClose={handleClose}
            onConfirm={handleConfirm}
            pendingLabel={copy.pendingLabel}
            status={status}
            title={copy.title}
            tone="neutral"
            width={DIALOG_WIDTH_WIDE}
          />
        ) : null}
      </Presence>
    </>
  );
}
