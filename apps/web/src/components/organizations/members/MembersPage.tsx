"use client";

import { UserPlusIcon } from "@heroicons/react/24/outline";
import { Button, Presence, Text } from "@huglead/ui";
import { useState } from "react";
import { useOrganizationRoster } from "../../../hooks/useOrganizationRoster";
import { useSession } from "../../../hooks/useSession";
import { canManageOrganization } from "../../../lib/organization-permissions";
import { useActiveOrganization } from "../../../providers/ActiveOrganizationProvider";
import { AppPage } from "../../shell/AppPage";
import { InviteMemberModal } from "./InviteMemberModal";
import { MembersSkeleton } from "./MembersSkeleton";
import { RosterList } from "./RosterList";

function InviteLabel() {
  return (
    <span className="[text-box:trim-both_cap_alphabetic]">
      Invite<span className="max-sm:hidden"> member</span>
    </span>
  );
}

export function MembersPage() {
  const organization = useActiveOrganization();
  const session = useSession();
  const selfUserId = session.data?.user.id ?? null;
  const { data, isPending, isError } = useOrganizationRoster(organization.id);
  const loadFailed = data === undefined && isError;
  const [inviteOpen, setInviteOpen] = useState(false);

  const canManage = canManageOrganization(organization.viewerRole);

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
      capped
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
          organizationId={organization.id}
        />
      ) : null}

      <Presence>
        {inviteOpen ? (
          <InviteMemberModal
            onClose={() => setInviteOpen(false)}
            organizationId={organization.id}
          />
        ) : null}
      </Presence>
    </AppPage>
  );
}
