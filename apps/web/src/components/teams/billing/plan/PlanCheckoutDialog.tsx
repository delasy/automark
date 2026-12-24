"use client";

import { Heading, Modal } from "@huglead/ui";
import { useId } from "react";
import { DialogCloseButton } from "../../../DialogCloseButton";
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
    <Modal labelledBy={titleId} onClose={onCancel} width="max-w-lg">
      <div className="flex shrink-0 justify-end px-4 pt-4">
        <Heading className="sr-only" id={titleId} level={4}>
          Checkout
        </Heading>
        <DialogCloseButton onClick={onCancel} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <PlanCheckoutPanel onCompleted={onCompleted} transactionId={transactionId} />
      </div>
    </Modal>
  );
}
