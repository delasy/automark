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
          This permanently removes{" "}
          <span className="font-medium wrap-anywhere text-fg">{organizationName}</span> for all of
          its members.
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
