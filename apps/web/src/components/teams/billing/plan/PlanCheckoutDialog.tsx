"use client";

import type { BillingInterval, SelfServeTeamPlanKey } from "@automark/shared/constants";
import type { SelfServePlanPricesDto } from "@automark/shared/dtos";
import { Heading, Modal } from "@automark/ui";
import { useId } from "react";
import { DialogCloseButton } from "../../../DialogCloseButton";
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
    <Modal labelledBy={titleId} onClose={onCancel} width="max-w-lg">
      <div className="flex shrink-0 justify-end px-4 pt-4">
        <Heading className="sr-only" id={titleId} level={4}>
          Plan checkout
        </Heading>
        <DialogCloseButton onClick={onCancel} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <PlanCheckoutPanel
          interval={interval}
          offer={offer}
          onCompleted={onCompleted}
          plan={plan}
          prices={prices}
          transactionId={transactionId}
        />
      </div>
    </Modal>
  );
}
