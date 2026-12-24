"use client";

import { UsersIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import type { TeamDto, TeamRosterInvitedDto } from "@huglead/shared/dtos";
import { useTeamPlan } from "../../../hooks/useTeamPlan";
import { useTeamRoster } from "../../../hooks/useTeamRoster";
import { HomeCard, HomeCardFact, HomeCardFactSkeleton, HomeCardFailure } from "./HomeCard";
import { HomeFaces, HomeFacesSkeleton } from "./HomeFaces";

interface HomeMembersCardProps {
  team: TeamDto;
}

interface MembersCardProps extends HomeMembersCardProps {
  canInvite: boolean;
  cap: number | null;
  capPending: boolean;
}

function describeInvites(invites: readonly TeamRosterInvitedDto[]): string {
  const waiting = invites.filter((invite) => !invite.expired).length;

  if (waiting === 0) {
    return "No pending invites";
  }

  return waiting === 1
    ? "One invite is waiting for a reply"
    : `${waiting} invites are waiting for a reply`;
}

function MembersCardBody({ canInvite, cap, capPending, team }: Readonly<MembersCardProps>) {
  const { data, isError } = useTeamRoster(team.id);

  if (data === undefined && isError) {
    return <HomeCardFailure>Couldn&apos;t load members.</HomeCardFailure>;
  }

  if (data === undefined || capPending) {
    return (
      <>
        <HomeCardFactSkeleton />
        <HomeFacesSkeleton />
      </>
    );
  }

  const { invites, members } = data;

  return (
    <>
      <HomeCardFact
        detail={describeInvites(invites)}
        value={cap === null ? String(members.length) : `${members.length} of ${cap}`}
      />
      <HomeFaces canInvite={canInvite} members={members} />
    </>
  );
}

function MembersCard(props: Readonly<MembersCardProps>) {
  return (
    <HomeCard
      href={routes.teamMembers(props.team.slug)}
      icon={UsersIcon}
      linkLabel="See members"
      title="Members"
    >
      <MembersCardBody {...props} />
    </HomeCard>
  );
}

export function HomeMembersCard({ team }: Readonly<HomeMembersCardProps>) {
  return <MembersCard canInvite={false} cap={null} capPending={false} team={team} />;
}

export function HomeManagedMembersCard({ team }: Readonly<HomeMembersCardProps>) {
  const { data: plan, failureCount, isPending } = useTeamPlan(team.id);

  return (
    <MembersCard
      canInvite
      cap={plan?.limits?.members ?? null}
      capPending={isPending && failureCount === 0}
      team={team}
    />
  );
}
