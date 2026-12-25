"use client";

import type { OrganizationRosterInvitedDto } from "@huglead/shared/dtos";
import { toast } from "sonner";
import { useAfterDone } from "../../../hooks/useAfterDone";
import { useRevokeInvite } from "../../../hooks/useRevokeInvite";
import { getErrorMessage } from "../../../lib/api-response";
import { failedLabel } from "../../../lib/async-labels";
import { ConfirmDialog } from "./ConfirmDialog";
import { INVITE_ERROR_MESSAGES } from "./invite-error-messages";

interface RevokeInviteDialogProps {
  invite: OrganizationRosterInvitedDto;
  onClose: () => void;
  onRevoked: () => void;
  organizationId: string;
}

export function RevokeInviteDialog({
  invite,
  onClose,
  onRevoked,
  organizationId,
}: Readonly<RevokeInviteDialogProps>) {
  const revokeInvite = useRevokeInvite();
  const { afterDone } = useAfterDone(onClose);

  const handleRevoke = async () => {
    try {
      await revokeInvite.mutateAsync({ organizationId, inviteId: invite.id });
      onRevoked();
      afterDone("Invite revoked");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to revoke invite", INVITE_ERROR_MESSAGES));
    }
  };

  return (
    <ConfirmDialog
      confirmLabel="Revoke invite"
      description={
        <>
          The invite link sent to{" "}
          <span className="font-medium wrap-anywhere text-fg">{invite.email}</span> stops working.
        </>
      }
      doneLabel="Revoked"
      failedLabel={failedLabel("revoke")}
      onClose={onClose}
      onConfirm={() => void handleRevoke()}
      pendingLabel="Revoking…"
      status={revokeInvite.status}
      title="Revoke this invite"
    />
  );
}
