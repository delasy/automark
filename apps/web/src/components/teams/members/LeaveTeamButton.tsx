"use client";

import { Button, Presence } from "@automark/ui";
import { ArrowRightStartOnRectangleIcon } from "@heroicons/react/24/outline";
import { useState } from "react";
import { toast } from "sonner";
import { useAfterDone } from "../../../hooks/useAfterDone";
import { useExitTeam } from "../../../hooks/useExitTeam";
import { useLeaveTeam } from "../../../hooks/useLeaveTeam";
import { getErrorMessage } from "../../../lib/api-response";
import { failedLabel } from "../../../lib/async-labels";
import { ConfirmDialog } from "./ConfirmDialog";
import { MEMBER_ERROR_MESSAGES } from "./invite-error-messages";

interface LeaveTeamButtonProps {
  teamId: string;
}

export function LeaveTeamButton({ teamId }: Readonly<LeaveTeamButtonProps>) {
  const leaveTeam = useLeaveTeam();
  const exitTeam = useExitTeam(teamId, { pruneOnUnmount: leaveTeam.isSuccess });
  const [confirmLeave, setConfirmLeave] = useState(false);

  const { afterDone } = useAfterDone(() => {
    setConfirmLeave(false);
    exitTeam();
  });

  const handleLeave = async () => {
    try {
      await leaveTeam.mutateAsync({ teamId });
      afterDone("Left the team");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to leave team", MEMBER_ERROR_MESSAGES));
    }
  };

  return (
    <>
      <Button color="danger" onClick={() => setConfirmLeave(true)} size="sm" variant="outline">
        <ArrowRightStartOnRectangleIcon className="size-4" />
        Leave team
      </Button>

      <Presence>
        {confirmLeave ? (
          <ConfirmDialog
            confirmLabel="Leave team"
            description="You'll lose access to this team. You can rejoin only via a new invite."
            doneLabel="Left"
            failedLabel={failedLabel("leave")}
            onClose={() => setConfirmLeave(false)}
            onConfirm={() => void handleLeave()}
            pendingLabel="Leaving…"
            status={leaveTeam.status}
            title="Leave this team"
          />
        ) : null}
      </Presence>
    </>
  );
}
