"use client";

import { UserPlusIcon } from "@heroicons/react/24/outline";
import { Button, Presence, Text } from "@huglead/ui";
import { useState } from "react";
import { useSession } from "../../../hooks/useSession";
import { useTeamRoster } from "../../../hooks/useTeamRoster";
import { useActiveTeam } from "../../../providers/ActiveTeamProvider";
import { AppPage } from "../../shell/AppPage";
import { InviteMemberModal } from "./InviteMemberModal";
import { MembersSkeleton } from "./MembersSkeleton";
import { RosterList } from "./RosterList";
import { canManageTeam } from "./team-permissions";

function InviteLabel() {
  return (
    <span className="[text-box:trim-both_cap_alphabetic]">
      Invite<span className="max-sm:hidden"> member</span>
    </span>
  );
}

export function MembersPage() {
  const team = useActiveTeam();
  const session = useSession();
  const selfUserId = session.data?.user.id ?? null;
  const { data, isPending, isError } = useTeamRoster(team.id);
  const loadFailed = data === undefined && isError;
  const [inviteOpen, setInviteOpen] = useState(false);

  const canManage = canManageTeam(team.viewerRole);

  return (
    <AppPage
      action={
        canManage ? (
          <Button aria-label="Invite member" onClick={() => setInviteOpen(true)} type="button">
            <UserPlusIcon />
            <InviteLabel />
          </Button>
        ) : null
      }
      title="Members"
    >
      {isPending ? <MembersSkeleton /> : null}

      {loadFailed ? (
        <div className="rounded-panel bg-bg px-6 py-12 text-center shadow-panel" role="alert">
          <Text className="text-card/5.5 text-fg-soft">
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
    </AppPage>
  );
}
