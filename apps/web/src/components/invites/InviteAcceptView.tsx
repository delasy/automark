"use client";

import { ArrowPathIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import { errors, httpStatus, routes } from "@huglead/shared/constants";
import type { TeamInvitePreviewDto } from "@huglead/shared/dtos";
import { withReturnPath } from "@huglead/shared/utils";
import { Button, Text } from "@huglead/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useAcceptInvite } from "../../hooks/useAcceptInvite";
import { ApiError, getErrorMessage } from "../../lib/api-response";
import { signOut } from "../../lib/auth-client";
import { AuthHeading } from "../auth/AuthHeading";
import { LogoTile } from "../LogoTile";
import { Note } from "../Note";
import { ROLE_LABELS } from "../teams/members/team-permissions";
import { InviteShell } from "./InviteShell";

interface InviteSessionUser {
  email: string;
}

interface InviteAcceptViewProps {
  invite: TeamInvitePreviewDto;
  sessionUser: InviteSessionUser | null;
  token: string;
}

const ACCEPT_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  [httpStatus.FORBIDDEN]: "Log in with the invited email address to accept this invite.",
  [httpStatus.CONFLICT]: "This invite has already been accepted.",
  [httpStatus.GONE]: "This invite has expired. Ask for a new one.",
};

function buildAuthHref(base: string, token: string, email: string): string {
  return withReturnPath(
    `${base}?${new URLSearchParams({ email }).toString()}`,
    routes.invite(token),
  );
}

export function InviteAcceptView({ invite, sessionUser, token }: Readonly<InviteAcceptViewProps>) {
  const router = useRouter();
  const acceptInvite = useAcceptInvite();
  const [noFreeSeat, setNoFreeSeat] = useState(false);

  const handleAccept = async () => {
    try {
      const result = await acceptInvite.mutateAsync({ token });
      setNoFreeSeat(false);
      toast.success(`You joined ${invite.teamName}`);
      router.replace(routes.teamHome(result.teamSlug));
    } catch (err) {
      if (err instanceof ApiError && err.message === errors.NO_FREE_SEAT) {
        setNoFreeSeat(true);
        return;
      }

      setNoFreeSeat(false);

      toast.error(
        getErrorMessage(err, "Couldn't accept the invite. Try again.", ACCEPT_ERROR_MESSAGES),
      );
    }
  };

  return (
    <InviteShell>
      <LogoTile className="mb-5 size-13" />
      <AuthHeading
        level={3}
        subtitle={<InviteSummary invite={invite} />}
        title={`Join ${invite.teamName}`}
      />
      <InviteAction
        invite={invite}
        isPending={acceptInvite.isPending}
        noFreeSeat={noFreeSeat}
        onAccept={handleAccept}
        sessionUser={sessionUser}
        token={token}
      />
    </InviteShell>
  );
}

interface InviteSummaryProps {
  invite: TeamInvitePreviewDto;
}

function InviteSummary({ invite }: Readonly<InviteSummaryProps>) {
  const invitedEmail = <strong className="font-medium text-fg">{invite.email}</strong>;

  if (invite.alreadyAccepted) {
    return <>This invitation has already been accepted by {invitedEmail}.</>;
  }

  return (
    <>
      <strong className="font-medium text-fg">{invite.inviterName}</strong> invited {invitedEmail}{" "}
      to join as {invite.role === "admin" ? "an" : "a"}{" "}
      <strong className="font-medium text-fg">{ROLE_LABELS[invite.role]}</strong>.
    </>
  );
}

interface InviteActionProps {
  invite: TeamInvitePreviewDto;
  isPending: boolean;
  noFreeSeat: boolean;
  onAccept: () => void;
  sessionUser: InviteSessionUser | null;
  token: string;
}

function InviteAction({
  invite,
  isPending,
  noFreeSeat,
  onAccept,
  sessionUser,
  token,
}: Readonly<InviteActionProps>) {
  if (invite.alreadyAccepted) {
    return <AcceptedAction isAuthed={sessionUser !== null} />;
  }

  if (invite.expired) {
    return <ExpiredNotice />;
  }

  if (noFreeSeat) {
    return (
      <NoFreeSeatNotice isRetrying={isPending} onRetry={onAccept} teamName={invite.teamName} />
    );
  }

  if (sessionUser === null) {
    return <LoggedOutActions email={invite.email} token={token} />;
  }

  if (sessionUser.email.toLowerCase() !== invite.email.toLowerCase()) {
    return (
      <MismatchNotice inviteEmail={invite.email} sessionEmail={sessionUser.email} token={token} />
    );
  }

  return (
    <Button className="w-full" disabled={isPending} onClick={onAccept} size="lg">
      <CheckCircleIcon />
      {isPending ? "Joining…" : "Accept invitation"}
    </Button>
  );
}

function ExpiredNotice() {
  return (
    <>
      <Text className="mb-4.5 text-row/5.25 text-fg-soft">
        This invitation has expired. Ask the team to resend it, then open the new link.
      </Text>
      <Button className="w-full" href={routes.home} size="lg" variant="outline">
        Go home
      </Button>
    </>
  );
}

interface NoFreeSeatNoticeProps {
  isRetrying: boolean;
  onRetry: () => void;
  teamName: string;
}

function NoFreeSeatNotice({ isRetrying, onRetry, teamName }: Readonly<NoFreeSeatNoticeProps>) {
  return (
    <>
      <Note className="mb-4" tone="accent">
        <b className="font-semibold">{teamName}</b> is at its plan&apos;s member limit, so you
        haven&apos;t joined yet. Ask the team owner to upgrade the plan. Your invite is still valid,
        so you can accept it once they do.
      </Note>
      <Button className="w-full" disabled={isRetrying} onClick={onRetry} size="lg">
        <ArrowPathIcon />
        {isRetrying ? "Trying…" : "Try again"}
      </Button>
    </>
  );
}

interface AcceptedActionProps {
  isAuthed: boolean;
}

function AcceptedAction({ isAuthed }: Readonly<AcceptedActionProps>) {
  return (
    <Button
      className="w-full"
      href={isAuthed ? routes.home : routes.login}
      size="lg"
      variant="outline"
    >
      {isAuthed ? "Go home" : "Log in"}
    </Button>
  );
}

interface MismatchNoticeProps {
  inviteEmail: string;
  sessionEmail: string;
  token: string;
}

function MismatchNotice({ inviteEmail, sessionEmail, token }: Readonly<MismatchNoticeProps>) {
  const router = useRouter();
  const [switching, setSwitching] = useState(false);

  const handleSwitch = async () => {
    setSwitching(true);
    await signOut();
    router.push(buildAuthHref(routes.login, token, inviteEmail));
  };

  return (
    <>
      <Note className="mb-4" tone="warning">
        You&apos;re logged in as <b className="font-semibold">{sessionEmail}</b>. Log in as the
        invited address to accept.
      </Note>
      <Button className="w-full" disabled={switching} onClick={handleSwitch} size="lg">
        {switching ? "Switching…" : "Switch account"}
      </Button>
    </>
  );
}

interface LoggedOutActionsProps {
  email: string;
  token: string;
}

function LoggedOutActions({ email, token }: Readonly<LoggedOutActionsProps>) {
  return (
    <div className="flex flex-col gap-2.5">
      <Button className="w-full" href={buildAuthHref(routes.login, token, email)} size="lg">
        Log in to accept
      </Button>
      <Button
        className="w-full"
        href={buildAuthHref(routes.signup, token, email)}
        size="lg"
        variant="outline"
      >
        Create an account
      </Button>
    </div>
  );
}
