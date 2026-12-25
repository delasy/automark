"use client";

import type { OrganizationRosterActiveDto } from "@huglead/shared/dtos";
import { Text } from "@huglead/ui";
import { toast } from "sonner";
import { useAfterDone } from "../../../hooks/useAfterDone";
import { useRemoveMember } from "../../../hooks/useRemoveMember";
import { getErrorMessage } from "../../../lib/api-response";
import { failedLabel } from "../../../lib/async-labels";
import { AccountAvatar } from "../../account/AccountAvatar";
import { ConfirmDialog } from "./ConfirmDialog";
import { MEMBER_ERROR_MESSAGES } from "./invite-error-messages";

interface RemoveMemberDialogProps {
  member: OrganizationRosterActiveDto;
  onClose: () => void;
  onRemoved: () => void;
  organizationId: string;
}

export function RemoveMemberDialog({
  member,
  onClose,
  onRemoved,
  organizationId,
}: Readonly<RemoveMemberDialogProps>) {
  const removeMember = useRemoveMember();
  const { afterDone } = useAfterDone(onClose);

  const handleRemove = async () => {
    try {
      await removeMember.mutateAsync({ organizationId, userId: member.userId });
      onRemoved();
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
          <span className="font-medium wrap-anywhere text-fg">{member.name}</span> loses access to
          this organization.
        </>
      }
      doneLabel="Removed"
      failedLabel={failedLabel("remove")}
      onClose={onClose}
      onConfirm={() => void handleRemove()}
      pendingLabel="Removing…"
      status={removeMember.status}
      title="Remove this member"
    >
      <div className="flex items-center gap-3 rounded-control-lg bg-bg-elevated p-3">
        <AccountAvatar
          className="size-9.5 shrink-0 text-dense"
          decorative
          image={member.image}
          name={member.name}
          shape="round"
        />
        <div className="min-w-0">
          <Text className="text-row/5.25 font-medium wrap-anywhere">{member.name}</Text>
          <Text className="text-label/5 wrap-anywhere text-fg-muted">{member.email}</Text>
        </div>
      </div>
    </ConfirmDialog>
  );
}
