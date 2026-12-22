"use client";

import type { TeamRosterActiveDto } from "@automark/shared/dtos";
import { toast } from "sonner";
import { useAfterDone } from "../../../hooks/useAfterDone";
import { useRemoveMember } from "../../../hooks/useRemoveMember";
import { getErrorMessage } from "../../../lib/api-response";
import { failedLabel } from "../../../lib/async-labels";
import { ConfirmDialog } from "./ConfirmDialog";
import { MEMBER_ERROR_MESSAGES } from "./invite-error-messages";

interface RemoveMemberDialogProps {
  member: TeamRosterActiveDto;
  onClose: () => void;
  teamId: string;
}

export function RemoveMemberDialog({ member, onClose, teamId }: Readonly<RemoveMemberDialogProps>) {
  const removeMember = useRemoveMember();
  const { afterDone } = useAfterDone(onClose);

  const handleRemove = async () => {
    try {
      await removeMember.mutateAsync({ teamId, userId: member.userId });
      afterDone(`Removed ${member.name}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to remove member", MEMBER_ERROR_MESSAGES));
    }
  };

  return (
    <ConfirmDialog
      confirmLabel="Remove member"
      description={
        <>
          <span className="font-medium text-fg">{member.name}</span> loses access to this team.
        </>
      }
      doneLabel="Removed"
      failedLabel={failedLabel("remove")}
      onClose={onClose}
      onConfirm={() => void handleRemove()}
      pendingLabel="Removing…"
      status={removeMember.status}
      title="Remove this member"
    />
  );
}
