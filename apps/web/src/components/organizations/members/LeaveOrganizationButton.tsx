"use client";

import { Button, Presence } from "@huglead/ui";
import { useState } from "react";
import { toast } from "sonner";
import { useAfterDone } from "../../../hooks/useAfterDone";
import { useExitOrganization } from "../../../hooks/useExitOrganization";
import { useLeaveOrganization } from "../../../hooks/useLeaveOrganization";
import { getErrorMessage } from "../../../lib/api-response";
import { failedLabel } from "../../../lib/async-labels";
import { ConfirmDialog } from "./ConfirmDialog";
import { MEMBER_ERROR_MESSAGES } from "./invite-error-messages";

interface LeaveOrganizationButtonProps {
  organizationId: string;
  size?: "md" | "sm";
}

export function LeaveOrganizationButton({
  size = "sm",
  organizationId,
}: Readonly<LeaveOrganizationButtonProps>) {
  const leaveOrganization = useLeaveOrganization();
  const exitOrganization = useExitOrganization(organizationId, {
    pruneOnUnmount: leaveOrganization.isSuccess,
  });
  const [confirmLeave, setConfirmLeave] = useState(false);

  const { afterDone } = useAfterDone(() => {
    setConfirmLeave(false);
    exitOrganization();
  });

  const handleLeave = async () => {
    try {
      await leaveOrganization.mutateAsync({ organizationId });
      afterDone("Left the organization");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to leave organization", MEMBER_ERROR_MESSAGES));
    }
  };

  return (
    <>
      <Button
        aria-label="Leave organization"
        color="danger"
        onClick={() => setConfirmLeave(true)}
        size={size}
        variant="outline"
      >
        {size === "sm" ? "Leave" : "Leave organization"}
      </Button>

      <Presence>
        {confirmLeave ? (
          <ConfirmDialog
            confirmLabel="Leave organization"
            description="You'll lose access to this organization. You can rejoin only via a new invite."
            doneLabel="Left"
            failedLabel={failedLabel("leave")}
            onClose={() => setConfirmLeave(false)}
            onConfirm={() => void handleLeave()}
            pendingLabel="Leaving…"
            status={leaveOrganization.status}
            title="Leave this organization"
          />
        ) : null}
      </Presence>
    </>
  );
}
