"use client";

import type { ButtonStatus } from "@automark/ui";
import { Modal } from "@automark/ui";
import { useId, type ReactNode } from "react";
import { DialogActions, DialogBody, DialogHeader } from "../../DialogLayout";
import { DIALOG_WIDTH } from "../../dialog-width";

interface ConfirmDialogProps {
  children?: ReactNode;
  confirmLabel: string;
  description: ReactNode;
  doneLabel?: string;
  failedLabel?: string;
  onClose: () => void;
  onConfirm: () => void;
  pendingLabel?: string;
  status?: ButtonStatus;
  title: string;
  tone?: "danger" | "neutral";
}

export function ConfirmDialog({
  children,
  confirmLabel,
  description,
  doneLabel,
  failedLabel,
  onClose,
  onConfirm,
  pendingLabel,
  status = "idle",
  title,
  tone = "danger",
}: Readonly<ConfirmDialogProps>) {
  const titleId = useId();
  const pending = status === "pending";
  const confirmText = pending && pendingLabel !== undefined ? pendingLabel : confirmLabel;

  return (
    <Modal labelledBy={titleId} onClose={onClose} width={DIALOG_WIDTH}>
      <DialogBody>
        <DialogHeader description={description} title={title} titleId={titleId} />

        {children}
      </DialogBody>

      <DialogActions
        cancelDisabled={pending}
        color={tone === "danger" ? "danger" : "primary"}
        doneLabel={doneLabel}
        failedLabel={failedLabel}
        onCancel={onClose}
        onConfirm={onConfirm}
        status={status}
      >
        {confirmText}
      </DialogActions>
    </Modal>
  );
}
