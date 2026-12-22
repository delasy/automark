"use client";

import { errors, httpStatus, routes } from "@automark/shared/constants";
import type { TeamInvitePreviewDto } from "@automark/shared/dtos";
import { withReturnPath } from "@automark/shared/utils";
import { Button, Heading, Text } from "@automark/ui";
import {
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
} from "@heroicons/react/24/outline";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useAcceptInvite } from "../../hooks/useAcceptInvite";
import { ApiError, getErrorMessage } from "../../lib/api-response";
import { signOut } from "../../lib/auth-client";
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
      <div className="flex flex-col gap-1.5">
        <Heading level={3}>Join {invite.teamName}</Heading>
        {invite.alreadyAccepted ? null : (
          <Text className="text-fg-muted">
            <span className="text-fg">{invite.inviterName}</span> invited{" "}
            <span className="font-mono wrap-anywhere text-fg">{invite.email}</span> to join as a{" "}
            <span className="text-fg">{ROLE_LABELS[invite.role]}</span>.
          </Text>
        )}
      </div>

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
    return <AcceptedNotice email={invite.email} isAuthed={sessionUser !== null} />;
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
    <Button disabled={isPending} onClick={onAccept}>
      <CheckCircleIcon className="size-4" />
      {isPending ? "Joining…" : "Accept invitation"}
    </Button>
  );
}

function ExpiredNotice() {
  return (
    <div className="flex flex-col gap-3">
      <Text className="text-fg-muted">
        This invitation has expired. Ask the team to resend it, then open the new link.
      </Text>
      <Button href={routes.home} variant="outline">
        Go home
      </Button>
    </div>
  );
}

interface NoFreeSeatNoticeProps {
  isRetrying: boolean;
  onRetry: () => void;
  teamName: string;
}

function NoFreeSeatNotice({ isRetrying, onRetry, teamName }: Readonly<NoFreeSeatNoticeProps>) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2 rounded-md bg-bg p-3 inset-ring inset-ring-border">
        <InformationCircleIcon className="mt-0.5 size-4 shrink-0 text-fg-muted" />
        <Text className="text-fg-muted">
          <span className="text-fg">{teamName}</span> is at its plan&apos;s member limit, so you
          haven&apos;t joined yet. Ask the team owner to upgrade the plan — your invite is still
          valid, so you can accept it once they do.
        </Text>
      </div>
      <Button disabled={isRetrying} onClick={onRetry}>
        <ArrowPathIcon className="size-4" />
        {isRetrying ? "Trying…" : "Try again"}
      </Button>
    </div>
  );
}

interface AcceptedNoticeProps {
  email: string;
  isAuthed: boolean;
}

function AcceptedNotice({ email, isAuthed }: Readonly<AcceptedNoticeProps>) {
  return (
    <div className="flex flex-col gap-3">
      <Text className="text-fg-muted">
        This invitation has already been accepted by{" "}
        <span className="font-mono text-fg">{email}</span>.
      </Text>
      <Button href={isAuthed ? routes.home : routes.login} variant="outline">
        {isAuthed ? "Go home" : "Log in"}
      </Button>
    </div>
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
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2 rounded-md bg-danger-tint p-3 inset-ring inset-ring-danger-line">
        <ExclamationTriangleIcon className="mt-0.5 size-4 flex-shrink-0 text-danger-ink" />
        <Text className="text-fg-muted">
          You&apos;re logged in as{" "}
          <span className="font-mono wrap-anywhere text-fg">{sessionEmail}</span>. Log in as the
          invited address to accept.
        </Text>
      </div>
      <Button disabled={switching} onClick={handleSwitch}>
        {switching ? "Switching…" : "Switch account"}
      </Button>
    </div>
  );
}

interface LoggedOutActionsProps {
  email: string;
  token: string;
}

function LoggedOutActions({ email, token }: Readonly<LoggedOutActionsProps>) {
  return (
    <div className="flex flex-col gap-2.5">
      <Button href={buildAuthHref(routes.login, token, email)}>Log in to accept</Button>
      <Button href={buildAuthHref(routes.signup, token, email)} variant="outline">
        Create an account
      </Button>
    </div>
  );
}
