"use client";

import type { ButtonStatus } from "@huglead/ui";
import { Modal } from "@huglead/ui";
import { useId, type ReactNode } from "react";
import { DialogActions, DialogBody, DialogHeader } from "../../DialogLayout";
import { DIALOG_WIDTH } from "../../dialog-width";

interface ConfirmDialogProps {
  cancelLabel?: string;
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
  width?: string;
}

export function ConfirmDialog({
  cancelLabel,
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
  width = DIALOG_WIDTH,
}: Readonly<ConfirmDialogProps>) {
  const titleId = useId();
  const pending = status === "pending";
  const confirmText = pending && pendingLabel !== undefined ? pendingLabel : confirmLabel;

  return (
    <Modal labelledBy={titleId} onClose={onClose} width={width}>
      <DialogHeader
        closeDisabled={pending}
        description={description}
        onClose={onClose}
        title={title}
        titleId={titleId}
      />
      <DialogBody>{children}</DialogBody>

      <DialogActions
        cancelDisabled={pending}
        cancelLabel={cancelLabel}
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
