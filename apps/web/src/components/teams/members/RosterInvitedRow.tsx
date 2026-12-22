"use client";

import type { TeamRosterInvitedDto } from "@automark/shared/dtos";
import { Chip, cn, MenuItem, MonoLabel, Text } from "@automark/ui";
import { EnvelopeIcon, PaperAirplaneIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { useBeforeDeadline } from "../../../hooks/useBeforeDeadline";
import { useResendInvite } from "../../../hooks/useResendInvite";
import { getErrorMessage } from "../../../lib/api-response";
import { ListHintTrigger, type ListHintHandle } from "../../ListHint";
import { RowActionsMenu } from "../../RowActionsMenu";
import { INVITE_ERROR_MESSAGES } from "./invite-error-messages";
import {
  ROSTER_CONTROLS_CLASS,
  ROSTER_NAME_CLASS,
  ROSTER_ROW_CLASS,
  ROSTER_SUB_CLASS,
} from "./roster-styles";
import { ROLE_LABELS } from "./team-permissions";

const RESEND_COOLDOWN_HINT = "Wait a minute before resending";

interface RosterInvitedRowProps {
  actionHint: ListHintHandle;
  canManage: boolean;
  invite: TeamRosterInvitedDto;
  onRevoke: (invite: TeamRosterInvitedDto) => void;
  teamId: string;
}

export function RosterInvitedRow({
  actionHint,
  canManage,
  invite,
  onRevoke,
  teamId,
}: Readonly<RosterInvitedRowProps>) {
  const resendInvite = useResendInvite();
  const coolingDown = useBeforeDeadline(
    !invite.canResend && !invite.expired ? invite.resendableAt : null,
  );

  const handleResend = async () => {
    if (coolingDown) {
      return;
    }

    try {
      await resendInvite.mutateAsync({ teamId, inviteId: invite.id });
      toast.success(`Invite resent to ${invite.email}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to resend invite", INVITE_ERROR_MESSAGES));
    }
  };

  return (
    <li className={ROSTER_ROW_CLASS}>
      <span
        aria-hidden="true"
        className={cn(
          "inline-grid size-9 shrink-0 place-items-center rounded-lg bg-bg-hover text-fg-muted",
          "outline -outline-offset-1 outline-border-strong outline-dashed",
        )}
      >
        <EnvelopeIcon className="size-4" />
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Text className={cn(ROSTER_NAME_CLASS, "truncate")}>{invite.email}</Text>
        <MonoLabel className={cn(ROSTER_SUB_CLASS, "truncate")}>
          invited by {invite.invitedBy.name}
        </MonoLabel>
      </div>

      <div className={cn(ROSTER_CONTROLS_CLASS, "flex-wrap")}>
        <span className="flex flex-wrap items-center gap-2">
          <Chip>{ROLE_LABELS[invite.role]}</Chip>
          {invite.expired ? <Chip color="danger">Expired</Chip> : null}
        </span>

        {canManage ? (
          <span className="flex justify-end">
            <RowActionsMenu
              actionHint={actionHint}
              busy={resendInvite.isPending}
              name={invite.email}
            >
              {(choose) => (
                <>
                  <ListHintTrigger
                    handle={actionHint}
                    hint={coolingDown ? RESEND_COOLDOWN_HINT : null}
                  >
                    <MenuItem disabled={coolingDown} onClick={choose(() => void handleResend())}>
                      <PaperAirplaneIcon className="size-4 text-fg-muted" />
                      Resend
                    </MenuItem>
                  </ListHintTrigger>

                  <MenuItem onClick={choose(() => onRevoke(invite))} tone="danger">
                    <XMarkIcon className="size-4" />
                    Revoke invite
                  </MenuItem>
                </>
              )}
            </RowActionsMenu>
          </span>
        ) : null}
      </div>
    </li>
  );
}
