"use client";

import { Modal } from "@huglead/ui";
import { useId } from "react";
import { DialogBody, DialogHeader } from "../../../DialogLayout";
import { DIALOG_WIDTH_CHECKOUT } from "../../../dialog-width";
import { PlanCheckoutPanel } from "./PlanCheckoutPanel";

interface PlanCheckoutDialogProps {
  onCancel: () => void;
  onCompleted: () => void;
  transactionId: string;
}

export function PlanCheckoutDialog({
  onCancel,
  onCompleted,
  transactionId,
}: Readonly<PlanCheckoutDialogProps>) {
  const titleId = useId();

  return (
    <Modal labelledBy={titleId} onClose={onCancel} width={DIALOG_WIDTH_CHECKOUT}>
      <DialogHeader onClose={onCancel} title="Checkout" titleId={titleId} />

      <DialogBody>
        <PlanCheckoutPanel onCompleted={onCompleted} transactionId={transactionId} />
      </DialogBody>
    </Modal>
  );
}
