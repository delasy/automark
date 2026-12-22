"use client";

import { Button, Presence, Text } from "@automark/ui";
import { UserPlusIcon } from "@heroicons/react/24/outline";
import { useState } from "react";
import { useSession } from "../../../hooks/useSession";
import { useTeamRoster } from "../../../hooks/useTeamRoster";
import { useActiveTeam } from "../../../providers/ActiveTeamProvider";
import { TeamSettingsLayout } from "../TeamSettingsLayout";
import { InviteMemberModal } from "./InviteMemberModal";
import { MembersSkeleton } from "./MembersSkeleton";
import { RosterList } from "./RosterList";
import { canManageTeam } from "./team-permissions";

export function MembersPage() {
  const team = useActiveTeam();
  const session = useSession();
  const selfUserId = session.data?.user.id ?? null;
  const { data, isPending, isError } = useTeamRoster(team.id);
  const loadFailed = data === undefined && isError;
  const [inviteOpen, setInviteOpen] = useState(false);

  const canManage = canManageTeam(team.viewerRole);

  return (
    <TeamSettingsLayout
      action={
        canManage ? (
          <Button className="whitespace-nowrap" onClick={() => setInviteOpen(true)} type="button">
            <UserPlusIcon className="size-4" />
            Invite member
          </Button>
        ) : null
      }
      title="Members"
    >
      {isPending ? <MembersSkeleton /> : null}

      {loadFailed ? (
        <div className="rounded-md py-12 text-center inset-ring inset-ring-border">
          <Text className="text-fg-muted">
            We couldn&apos;t load the member list. Try refreshing the page.
          </Text>
        </div>
      ) : null}

      {data !== undefined ? (
        <RosterList
          canManage={canManage}
          invites={data.invites}
          members={data.members}
          selfUserId={selfUserId}
          teamId={team.id}
        />
      ) : null}

      <Presence>
        {inviteOpen ? (
          <InviteMemberModal
            onClose={() => setInviteOpen(false)}
            teamId={team.id}
            teamSlug={team.slug}
            viewerRole={team.viewerRole}
          />
        ) : null}
      </Presence>
    </TeamSettingsLayout>
  );
}
