"use client";

import type {
  OrganizationRosterActiveDto,
  OrganizationRosterInvitedDto,
} from "@huglead/shared/dtos";
import { Presence } from "@huglead/ui";
import { useEffect, useRef, useState } from "react";
import { ListHint, useListHint } from "../../ListHint";
import { RemoveMemberDialog } from "./RemoveMemberDialog";
import { RevokeInviteDialog } from "./RevokeInviteDialog";
import { RosterActiveRow } from "./RosterActiveRow";
import { RosterEmptyState } from "./RosterEmptyState";
import { RosterInvitedRow } from "./RosterInvitedRow";
import { RosterPanel } from "./RosterPanel";

interface RosterListProps {
  canManage: boolean;
  invites: OrganizationRosterInvitedDto[];
  members: OrganizationRosterActiveDto[];
  selfUserId: string | null;
  organizationId: string;
}

export function RosterList({
  canManage,
  invites,
  members,
  selfUserId,
  organizationId,
}: Readonly<RosterListProps>) {
  const [removing, setRemoving] = useState<OrganizationRosterActiveDto | null>(null);
  const [revoking, setRevoking] = useState<OrganizationRosterInvitedDto | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const rowRemovedRef = useRef(false);
  const nameHint = useListHint();
  const actionHint = useListHint();

  const markRowRemoved = () => {
    rowRemovedRef.current = true;
  };

  useEffect(() => {
    if (removing === null && revoking === null && rowRemovedRef.current) {
      rowRemovedRef.current = false;
      listRef.current?.focus({ preventScroll: true });
    }
  }, [removing, revoking]);

  return (
    <>
      {members.length === 0 && invites.length === 0 ? (
        <RosterEmptyState />
      ) : (
        <>
          <RosterPanel listRef={listRef}>
            {members.map((member) => (
              <RosterActiveRow
                actionHint={actionHint}
                canManage={canManage}
                isSelf={member.userId === selfUserId}
                key={member.id}
                member={member}
                nameHint={nameHint}
                onRemove={setRemoving}
                organizationId={organizationId}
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
                organizationId={organizationId}
              />
            ))}
          </RosterPanel>

          <ListHint handle={nameHint} whenTruncated />
          <ListHint handle={actionHint} />
        </>
      )}

      <Presence>
        {removing === null ? null : (
          <RemoveMemberDialog
            member={removing}
            onClose={() => setRemoving(null)}
            onRemoved={markRowRemoved}
            organizationId={organizationId}
          />
        )}
      </Presence>

      <Presence>
        {revoking === null ? null : (
          <RevokeInviteDialog
            invite={revoking}
            onClose={() => setRevoking(null)}
            onRevoked={markRowRemoved}
            organizationId={organizationId}
          />
        )}
      </Presence>
    </>
  );
}
