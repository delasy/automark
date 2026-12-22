"use client";

import type { ButtonStatus } from "@automark/ui";
import { Field, Input, Label, Modal } from "@automark/ui";
import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { failedLabel } from "../lib/async-labels";
import { DialogActions, DialogBody, DialogHeader } from "./DialogLayout";
import { DIALOG_WIDTH } from "./dialog-width";

const COARSE_POINTER_QUERY = "(pointer: coarse)";

interface DeleteConfirmDialogProps {
  description: ReactNode;
  entityLabel: string;
  entityName: string;
  onClose: () => void;
  onConfirm: () => void;
  status: ButtonStatus;
}

export function DeleteConfirmDialog({
  description,
  entityLabel,
  entityName,
  onClose,
  onConfirm,
  status,
}: Readonly<DeleteConfirmDialogProps>) {
  const [confirmation, setConfirmation] = useState("");
  const canDelete = confirmation.trim() === entityName && status !== "pending";
  const titleId = useId();
  const confirmInputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (window.matchMedia(COARSE_POINTER_QUERY).matches) {
      return;
    }

    inputRef.current?.focus();
  }, []);

  return (
    <Modal labelledBy={titleId} onClose={onClose} width={DIALOG_WIDTH}>
      <DialogBody>
        <DialogHeader description={description} title={`Delete ${entityLabel}`} titleId={titleId} />

        <Field className="gap-1.5">
          <Label htmlFor={confirmInputId}>Type the {entityLabel} name to confirm</Label>
          <Input
            autoComplete="off"
            className="font-mono"
            id={confirmInputId}
            onChange={(event) => setConfirmation(event.target.value)}
            ref={inputRef}
            value={confirmation}
          />
        </Field>
      </DialogBody>

      <DialogActions
        color="danger"
        disabled={!canDelete}
        doneLabel="Deleted"
        failedLabel={failedLabel("delete")}
        onCancel={onClose}
        onConfirm={onConfirm}
        status={status}
      >
        {status === "pending" ? "Deleting…" : `Delete ${entityLabel}`}
      </DialogActions>
    </Modal>
  );
}
