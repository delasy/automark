"use client";

import type { BillingInterval, SelfServeTeamPlanKey } from "@huglead/shared/constants";
import type { SelfServePlanPricesDto } from "@huglead/shared/dtos";
import { Modal } from "@huglead/ui";
import { useId } from "react";
import { DialogBody, DialogHeader } from "../../../DialogLayout";
import { DIALOG_WIDTH_CHECKOUT } from "../../../dialog-width";
import { PlanCheckoutPanel } from "./PlanCheckoutPanel";
import type { PlanCheckoutOffer } from "./plan.util";

interface PlanCheckoutDialogProps {
  interval: BillingInterval;
  offer: PlanCheckoutOffer;
  onCancel: () => void;
  onCompleted: () => void;
  plan: SelfServeTeamPlanKey;
  prices: SelfServePlanPricesDto;
  transactionId: string;
}

export function PlanCheckoutDialog({
  interval,
  offer,
  onCancel,
  onCompleted,
  plan,
  prices,
  transactionId,
}: Readonly<PlanCheckoutDialogProps>) {
  const titleId = useId();

  return (
    <Modal labelledBy={titleId} onClose={onCancel} width={DIALOG_WIDTH_CHECKOUT}>
      <DialogHeader onClose={onCancel} title="Plan checkout" titleId={titleId} />

      <DialogBody>
        <PlanCheckoutPanel
          interval={interval}
          offer={offer}
          onCompleted={onCompleted}
          plan={plan}
          prices={prices}
          transactionId={transactionId}
        />
      </DialogBody>
    </Modal>
  );
}
