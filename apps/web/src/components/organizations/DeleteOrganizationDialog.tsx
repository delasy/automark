"use client";

import type { ButtonStatus } from "@huglead/ui";
import { DeleteConfirmDialog } from "../DeleteConfirmDialog";

interface DeleteOrganizationDialogProps {
  onClose: () => void;
  onConfirm: () => void;
  organizationName: string;
  status: ButtonStatus;
}

export function DeleteOrganizationDialog({
  onClose,
  onConfirm,
  status,
  organizationName,
}: Readonly<DeleteOrganizationDialogProps>) {
  return (
    <DeleteConfirmDialog
      description={
        <>
          Every member loses access to{" "}
          <span className="font-medium wrap-anywhere text-fg">{organizationName}</span>, all its
          searches stop, and any subscription is canceled at once.
        </>
      }
      entityLabel="organization"
      entityName={organizationName}
      onClose={onClose}
      onConfirm={onConfirm}
      status={status}
    />
  );
}
