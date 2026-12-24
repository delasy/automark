"use client";

import type { ButtonStatus } from "@huglead/ui";
import { DeleteConfirmDialog } from "../DeleteConfirmDialog";

interface DeleteTeamDialogProps {
  onClose: () => void;
  onConfirm: () => void;
  status: ButtonStatus;
  teamName: string;
}

export function DeleteTeamDialog({
  onClose,
  onConfirm,
  status,
  teamName,
}: Readonly<DeleteTeamDialogProps>) {
  return (
    <DeleteConfirmDialog
      description={
        <>
          This permanently removes{" "}
          <span className="font-medium wrap-anywhere text-fg">{teamName}</span> for all of its
          members.
        </>
      }
      entityLabel="team"
      entityName={teamName}
      onClose={onClose}
      onConfirm={onConfirm}
      status={status}
    />
  );
}
