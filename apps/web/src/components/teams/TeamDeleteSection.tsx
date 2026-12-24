"use client";

import { TrashIcon } from "@heroicons/react/24/outline";
import type { TeamDto } from "@huglead/shared/dtos";
import { Button, Presence, Text } from "@huglead/ui";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useAfterDone } from "../../hooks/useAfterDone";
import { useDeleteTeam } from "../../hooks/useDeleteTeam";
import { useExitTeam } from "../../hooks/useExitTeam";
import { useTeams } from "../../hooks/useTeams";
import { getErrorMessage } from "../../lib/api-response";
import { AccountSection } from "../account/AccountSection";
import { DeleteTeamDialog } from "./DeleteTeamDialog";

const DELETE_TEAM_NOTE = "Permanently removes the team for every member.";

const LAST_TEAM_BLOCK = "You can't delete your only team.";

interface TeamDeleteSectionProps {
  team: TeamDto;
}

export function TeamDeleteSection({ team }: Readonly<TeamDeleteSectionProps>) {
  const deleteTeam = useDeleteTeam();
  const exitTeam = useExitTeam(team.id, { pruneOnUnmount: deleteTeam.isSuccess });
  const { data: teams } = useTeams();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const isLastTeam = teams !== undefined && teams.length <= 1;
  const block = isLastTeam ? LAST_TEAM_BLOCK : null;

  const openConfirm = useCallback(() => {
    if (block !== null) {
      return;
    }

    setConfirmOpen(true);
  }, [block]);
  const closeConfirm = useCallback(() => setConfirmOpen(false), []);
  const finishDelete = useCallback(() => {
    setConfirmOpen(false);
    exitTeam();
  }, [exitTeam]);
  const { afterDone } = useAfterDone(finishDelete);

  const handleConfirm = useCallback(async () => {
    try {
      await deleteTeam.mutateAsync({ teamId: team.id });
      afterDone("Team deleted");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete team"));
    }
  }, [afterDone, deleteTeam, team.id]);

  if (team.viewerRole !== "owner") {
    return null;
  }

  return (
    <AccountSection description="Deleting a team can't be undone." title="Delete team">
      <div className="flex flex-col items-start gap-3.5 sm:flex-row sm:items-center sm:justify-between">
        <Text className="text-row/5 text-fg-soft">{block ?? DELETE_TEAM_NOTE}</Text>

        <Button
          color="danger"
          disabled={teams === undefined || block !== null}
          onClick={openConfirm}
          type="button"
          variant="outline"
        >
          <TrashIcon />
          Delete team
        </Button>
      </div>

      <Presence>
        {confirmOpen ? (
          <DeleteTeamDialog
            onClose={closeConfirm}
            onConfirm={handleConfirm}
            status={deleteTeam.status}
            teamName={team.name}
          />
        ) : null}
      </Presence>
    </AccountSection>
  );
}
