"use client";

import type { AssignableTeamRole, TeamRosterActiveDto } from "@automark/shared/dtos";
import { cn, MenuItem, MonoLabel } from "@automark/ui";
import { UserMinusIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { useChangeMemberRole } from "../../../hooks/useChangeMemberRole";
import { getErrorMessage } from "../../../lib/api-response";
import { AccountAvatar } from "../../account/AccountAvatar";
import type { ListHintHandle } from "../../ListHint";
import { RowActionsMenu } from "../../RowActionsMenu";
import { TruncatedListLine } from "../../TruncatedLine";
import { MEMBER_ERROR_MESSAGES } from "./invite-error-messages";
import { LeaveTeamButton } from "./LeaveTeamButton";
import { RoleBadge } from "./RoleBadge";
import { RoleSelect } from "./RoleSelect";
import {
  ROSTER_CONTROLS_CLASS,
  ROSTER_NAME_CLASS,
  ROSTER_ROW_CLASS,
  ROSTER_SUB_CLASS,
} from "./roster-styles";

interface RosterActiveRowProps {
  actionHint: ListHintHandle;
  canManage: boolean;
  isSelf: boolean;
  member: TeamRosterActiveDto;
  nameHint: ListHintHandle;
  onRemove: (member: TeamRosterActiveDto) => void;
  teamId: string;
}

function isAssignable(role: TeamRosterActiveDto["role"]): role is AssignableTeamRole {
  return role === "admin" || role === "member";
}

export function RosterActiveRow({
  actionHint,
  canManage,
  isSelf,
  member,
  nameHint,
  onRemove,
  teamId,
}: Readonly<RosterActiveRowProps>) {
  const changeRole = useChangeMemberRole();

  const isOwner = member.role === "owner";
  const showRoleSelect = canManage && !isOwner && isAssignable(member.role);
  const showRemove = canManage && !isOwner && !isSelf;
  const showLeave = isSelf && !isOwner;

  const handleRoleChange = async (role: AssignableTeamRole) => {
    try {
      await changeRole.mutateAsync({ teamId, userId: member.userId, body: { role } });
      toast.success(`${member.name} is now ${role === "admin" ? "an Admin" : "a Member"}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update role", MEMBER_ERROR_MESSAGES));
    }
  };

  return (
    <li className={ROSTER_ROW_CLASS}>
      <AccountAvatar className="size-9 text-xs" image={member.image} name={member.name} />

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <TruncatedListLine
            className={ROSTER_NAME_CLASS}
            clamp
            handle={nameHint}
            text={member.name}
          />
          {isSelf ? <span className="shrink-0 text-sm/4 text-fg-muted">(you)</span> : null}
        </div>
        <MonoLabel className={cn(ROSTER_SUB_CLASS, "wrap-anywhere")}>{member.email}</MonoLabel>
      </div>

      <div className={ROSTER_CONTROLS_CLASS}>
        {showRoleSelect && isAssignable(member.role) ? (
          <RoleSelect
            aria-label={`Role for ${member.name}`}
            disabled={changeRole.isPending}
            onChange={handleRoleChange}
            value={member.role}
          />
        ) : (
          <span className="flex">
            <RoleBadge role={member.role} />
          </span>
        )}

        {showRemove ? (
          <span className="flex sm:justify-self-end">
            <RowActionsMenu actionHint={actionHint} name={member.name}>
              {(choose) => (
                <MenuItem onClick={choose(() => onRemove(member))} tone="danger">
                  <UserMinusIcon className="size-4" />
                  Remove
                </MenuItem>
              )}
            </RowActionsMenu>
          </span>
        ) : null}

        {showLeave ? <LeaveTeamButton teamId={teamId} /> : null}
      </div>
    </li>
  );
}
