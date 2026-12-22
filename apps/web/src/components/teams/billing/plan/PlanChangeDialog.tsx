"use client";

import type {
  BillingInterval,
  PlanUsage,
  SelfServeTeamPlanKey,
  TeamPlanKey,
} from "@automark/shared/constants";
import type { SelfServePlanPricesDto } from "@automark/shared/dtos";
import type { ButtonStatus } from "@automark/ui";
import { Modal } from "@automark/ui";
import { useId, useState } from "react";
import { useAfterDone } from "../../../../hooks/useAfterDone";
import { DialogCloseButton } from "../../../DialogCloseButton";
import { DialogActions, DialogHeader, DialogTop } from "../../../DialogLayout";
import { DIALOG_WIDTH } from "../../../dialog-width";
import { PlanCardGrid } from "./PlanCardGrid";
import { PlanChangeSummary } from "./PlanChangeSummary";
import { PlanEnterpriseRow } from "./PlanEnterpriseRow";
import { getPlanChangeConfirmCopy, resolvePlanPrice } from "./plan.util";

interface PlanChangeDialogProps {
  currentPlan: TeamPlanKey;
  interval: BillingInterval;
  onClose: () => void;
  onConfirm: (plan: SelfServeTeamPlanKey) => Promise<boolean>;
  pending: boolean;
  periodEnd: string | null;
  prices: SelfServePlanPricesDto;
  trialing: boolean;
  usage: PlanUsage;
}

export function PlanChangeDialog({
  currentPlan,
  interval,
  onClose,
  onConfirm,
  pending,
  periodEnd,
  prices,
  trialing,
  usage,
}: Readonly<PlanChangeDialogProps>) {
  const [target, setTarget] = useState<SelfServeTeamPlanKey | null>(null);
  const [status, setStatus] = useState<ButtonStatus>("idle");
  const [fromPlan, setFromPlan] = useState<TeamPlanKey | null>(null);
  const startPlan = fromPlan ?? currentPlan;
  const busy = pending || status === "pending";
  const titleId = useId();

  const targetPrice = target === null ? null : resolvePlanPrice(target, prices, interval);
  const copy =
    target === null
      ? null
      : getPlanChangeConfirmCopy(startPlan, target, {
          interval,
          periodEnd,
          price: targetPrice,
          trialing,
        });

  const { afterDone } = useAfterDone(onClose);

  const handleClose = () => {
    if (!busy) {
      onClose();
    }
  };

  const handleConfirm = () => {
    if (target === null || busy) {
      return;
    }

    setStatus("pending");
    setFromPlan(currentPlan);
    void onConfirm(target).then((accepted) => {
      setStatus(accepted ? "success" : "error");

      if (accepted) {
        afterDone();
      } else {
        setFromPlan(null);
      }
    });
  };

  const handleBack = () => {
    setStatus("idle");
    setFromPlan(null);
    setTarget(null);
  };

  return (
    <Modal
      labelledBy={titleId}
      onClose={handleClose}
      width={copy === null ? "max-w-260" : DIALOG_WIDTH}
    >
      <DialogTop>
        <DialogHeader
          description={copy?.description}
          title={copy?.title ?? "Change plan"}
          titleId={titleId}
        >
          <DialogCloseButton onClick={handleClose} />
        </DialogHeader>
      </DialogTop>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {target === null ? (
          <div className="flex flex-col gap-4">
            <PlanCardGrid
              actionEmphasis="quiet"
              busyPlan={null}
              changeTiming={{ periodEnd, trialing }}
              currentPlan={startPlan}
              disabled={busy}
              interval={interval}
              offer={null}
              onSelect={setTarget}
              prices={prices}
              selectedPlan={null}
              usage={usage}
            />

            <PlanEnterpriseRow />
          </div>
        ) : (
          <PlanChangeSummary
            currentPlan={startPlan}
            interval={interval}
            price={targetPrice}
            target={target}
          />
        )}
      </div>

      {copy === null ? null : (
        <DialogActions
          autoFocus
          cancelDisabled={busy}
          cancelLabel="Back"
          disabled={busy}
          doneLabel={copy.doneLabel}
          failedLabel={copy.failedLabel}
          onCancel={handleBack}
          onConfirm={handleConfirm}
          status={status}
        >
          {busy ? copy.pendingLabel : copy.confirmLabel}
        </DialogActions>
      )}
    </Modal>
  );
}
