"use client";

import type { TeamRosterActiveDto, TeamRosterInvitedDto } from "@automark/shared/dtos";
import { cn, Presence } from "@automark/ui";
import { useState } from "react";
import { ListHint, useListHint } from "../../ListHint";
import { RemoveMemberDialog } from "./RemoveMemberDialog";
import { RevokeInviteDialog } from "./RevokeInviteDialog";
import { RosterActiveRow } from "./RosterActiveRow";
import { RosterEmptyState } from "./RosterEmptyState";
import { RosterInvitedRow } from "./RosterInvitedRow";

interface RosterListProps {
  canManage: boolean;
  invites: TeamRosterInvitedDto[];
  members: TeamRosterActiveDto[];
  selfUserId: string | null;
  teamId: string;
}

export function RosterList({
  canManage,
  invites,
  members,
  selfUserId,
  teamId,
}: Readonly<RosterListProps>) {
  const [removing, setRemoving] = useState<TeamRosterActiveDto | null>(null);
  const [revoking, setRevoking] = useState<TeamRosterInvitedDto | null>(null);
  const nameHint = useListHint();
  const actionHint = useListHint();

  return (
    <>
      {members.length === 0 && invites.length === 0 ? (
        <RosterEmptyState />
      ) : (
        <>
          <ul
            className={cn(
              "grid grid-cols-1 divide-y divide-border rounded-card inset-ring inset-ring-border",
              "sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]",
            )}
          >
            {members.map((member) => (
              <RosterActiveRow
                actionHint={actionHint}
                canManage={canManage}
                isSelf={member.userId === selfUserId}
                key={member.id}
                member={member}
                nameHint={nameHint}
                onRemove={setRemoving}
                teamId={teamId}
              />
            ))}

            {invites.map((invite) => (
              <RosterInvitedRow
                actionHint={actionHint}
                canManage={canManage}
                invite={invite}
                key={invite.id}
                onRevoke={setRevoking}
                teamId={teamId}
              />
            ))}
          </ul>

          <ListHint handle={nameHint} whenTruncated />
          <ListHint handle={actionHint} />
        </>
      )}

      <Presence>
        {removing === null ? null : (
          <RemoveMemberDialog member={removing} onClose={() => setRemoving(null)} teamId={teamId} />
        )}
      </Presence>

      <Presence>
        {revoking === null ? null : (
          <RevokeInviteDialog invite={revoking} onClose={() => setRevoking(null)} teamId={teamId} />
        )}
      </Presence>
    </>
  );
}
