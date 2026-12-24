"use client";

import type { TeamRosterActiveDto, TeamRosterInvitedDto } from "@huglead/shared/dtos";
import { Presence } from "@huglead/ui";
import { useState } from "react";
import { ListHint, useListHint } from "../../ListHint";
import { RemoveMemberDialog } from "./RemoveMemberDialog";
import { RevokeInviteDialog } from "./RevokeInviteDialog";
import { RosterActiveRow } from "./RosterActiveRow";
import { RosterEmptyState } from "./RosterEmptyState";
import { RosterInvitedRow } from "./RosterInvitedRow";
import { RosterPanel } from "./RosterPanel";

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
          <RosterPanel>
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
                nameHint={nameHint}
                onRevoke={setRevoking}
                teamId={teamId}
              />
            ))}
          </RosterPanel>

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
