"use client";

import type { ButtonStatus } from "@automark/ui";
import { Modal } from "@automark/ui";
import type { ReactNode, SubmitEventHandler } from "react";
import { useId } from "react";
import { DialogActions, DialogBody, DialogHeader } from "./DialogLayout";
import { DIALOG_WIDTH } from "./dialog-width";

interface ModalFormShellProps {
  children: ReactNode;
  description?: ReactNode;
  disabled: boolean;
  doneLabel: string;
  failedLabel: string;
  invalid: boolean;
  onClose: () => void;
  onSubmit: SubmitEventHandler<HTMLFormElement>;
  status: ButtonStatus;
  submitIcon?: ReactNode;
  submitLabel: string;
  title: string;
}

export function ModalFormShell({
  children,
  description,
  disabled,
  doneLabel,
  failedLabel,
  invalid,
  onClose,
  onSubmit,
  status,
  submitIcon,
  submitLabel,
  title,
}: Readonly<ModalFormShellProps>) {
  const titleId = useId();

  return (
    <Modal labelledBy={titleId} onClose={onClose} width={DIALOG_WIDTH}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={onSubmit}>
        <DialogBody>
          <DialogHeader description={description} title={title} titleId={titleId} />
          {children}
        </DialogBody>

        <DialogActions
          disabled={disabled}
          doneLabel={doneLabel}
          failedLabel={failedLabel}
          onCancel={onClose}
          softDisabled={invalid}
          status={status}
          type="submit"
        >
          {status === "pending" ? null : submitIcon}
          {submitLabel}
        </DialogActions>
      </form>
    </Modal>
  );
}
