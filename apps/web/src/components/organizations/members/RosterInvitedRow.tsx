"use client";

import { EnvelopeIcon, PaperAirplaneIcon, XMarkIcon } from "@heroicons/react/24/outline";
import type { OrganizationRosterInvitedDto } from "@huglead/shared/dtos";
import { Chip, cn, MenuItem } from "@huglead/ui";
import { toast } from "sonner";
import { useBeforeDeadline } from "../../../hooks/useBeforeDeadline";
import { useResendInvite } from "../../../hooks/useResendInvite";
import { getErrorMessage } from "../../../lib/api-response";
import { ROLE_LABELS } from "../../../lib/organization-permissions";
import { ListHintTrigger, type ListHintHandle } from "../../ListHint";
import { RowActionsMenu } from "../../RowActionsMenu";
import { TruncatedListLine } from "../../TruncatedLine";
import { INVITE_ERROR_MESSAGES } from "./invite-error-messages";
import {
  ROSTER_ACTION_CLASS,
  ROSTER_AVATAR_CLASS,
  ROSTER_NAME_CLASS,
  ROSTER_PERSON_CLASS,
  ROSTER_ROLE_CLASS,
  ROSTER_ROW_CLASS,
  ROSTER_SUB_CLASS,
} from "./roster-styles";

const RESEND_COOLDOWN_HINT = "Wait a minute before resending";

interface RosterInvitedRowProps {
  actionHint: ListHintHandle;
  canManage: boolean;
  invite: OrganizationRosterInvitedDto;
  nameHint: ListHintHandle;
  onRevoke: (invite: OrganizationRosterInvitedDto) => void;
  organizationId: string;
}

export function RosterInvitedRow({
  actionHint,
  canManage,
  invite,
  nameHint,
  onRevoke,
  organizationId,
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
      await resendInvite.mutateAsync({ organizationId, inviteId: invite.id });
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
          ROSTER_AVATAR_CLASS,
          "inline-grid place-items-center bg-accent-wash text-accent",
        )}
      >
        <EnvelopeIcon className="size-4.5" />
      </span>

      <div className={ROSTER_PERSON_CLASS}>
        <TruncatedListLine className={ROSTER_NAME_CLASS} handle={nameHint} text={invite.email} />
        <TruncatedListLine
          className={ROSTER_SUB_CLASS}
          handle={nameHint}
          text={`Invited by ${invite.invitedBy.name}`}
        />
      </div>

      <div className={ROSTER_ROLE_CLASS}>
        <Chip>{ROLE_LABELS[invite.role]}</Chip>
        {invite.expired ? <Chip color="danger">Expired</Chip> : null}
      </div>

      {canManage ? (
        <div className={ROSTER_ACTION_CLASS}>
          <RowActionsMenu actionHint={actionHint} busy={resendInvite.isPending} name={invite.email}>
            {(choose) => (
              <>
                <ListHintTrigger
                  handle={actionHint}
                  hint={coolingDown ? RESEND_COOLDOWN_HINT : null}
                >
                  <MenuItem disabled={coolingDown} onClick={choose(() => void handleResend())}>
                    <PaperAirplaneIcon />
                    Resend
                  </MenuItem>
                </ListHintTrigger>

                <MenuItem onClick={choose(() => onRevoke(invite))} tone="danger">
                  <XMarkIcon />
                  Revoke invite
                </MenuItem>
              </>
            )}
          </RowActionsMenu>
        </div>
      ) : null}
    </li>
  );
}
