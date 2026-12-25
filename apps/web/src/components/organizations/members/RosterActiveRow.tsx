"use client";

import { UserMinusIcon } from "@heroicons/react/24/outline";
import type { AssignableOrganizationRole, OrganizationRosterActiveDto } from "@huglead/shared/dtos";
import { cn, MenuItem } from "@huglead/ui";
import { toast } from "sonner";
import { useChangeMemberRole } from "../../../hooks/useChangeMemberRole";
import { getErrorMessage } from "../../../lib/api-response";
import { AccountAvatar } from "../../account/AccountAvatar";
import type { ListHintHandle } from "../../ListHint";
import { RowActionsMenu } from "../../RowActionsMenu";
import { TruncatedListLine } from "../../TruncatedLine";
import { MEMBER_ERROR_MESSAGES } from "./invite-error-messages";
import { LeaveOrganizationButton } from "./LeaveOrganizationButton";
import { RoleBadge } from "./RoleBadge";
import { RoleSelect } from "./RoleSelect";
import {
  ROSTER_ACTION_CLASS,
  ROSTER_ACTION_GAP_CLASS,
  ROSTER_AVATAR_CLASS,
  ROSTER_NAME_CLASS,
  ROSTER_PERSON_CLASS,
  ROSTER_ROLE_CLASS,
  ROSTER_ROW_CLASS,
  ROSTER_SUB_CLASS,
} from "./roster-styles";

interface RosterActiveRowProps {
  actionHint: ListHintHandle;
  canManage: boolean;
  isSelf: boolean;
  member: OrganizationRosterActiveDto;
  nameHint: ListHintHandle;
  onRemove: (member: OrganizationRosterActiveDto) => void;
  organizationId: string;
}

function isAssignable(
  role: OrganizationRosterActiveDto["role"],
): role is AssignableOrganizationRole {
  return role === "admin" || role === "member";
}

export function RosterActiveRow({
  actionHint,
  canManage,
  isSelf,
  member,
  nameHint,
  onRemove,
  organizationId,
}: Readonly<RosterActiveRowProps>) {
  const changeRole = useChangeMemberRole();

  const isOwner = member.role === "owner";
  const showRoleSelect = canManage && !isOwner && isAssignable(member.role);
  const showRemove = canManage && !isOwner && !isSelf;
  const showLeave = isSelf && !isOwner;

  const handleRoleChange = async (role: AssignableOrganizationRole) => {
    try {
      await changeRole.mutateAsync({ organizationId, userId: member.userId, body: { role } });
      toast.success(`${member.name} is now ${role === "admin" ? "an Admin" : "a Member"}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update role", MEMBER_ERROR_MESSAGES));
    }
  };

  return (
    <li className={ROSTER_ROW_CLASS}>
      <AccountAvatar
        className={ROSTER_AVATAR_CLASS}
        image={member.image}
        name={member.name}
        shape="round"
      />

      <div className={ROSTER_PERSON_CLASS}>
        <div className="flex min-w-0 items-baseline gap-1.5">
          <TruncatedListLine
            className={ROSTER_NAME_CLASS}
            clamp
            handle={nameHint}
            text={member.name}
          />
          {isSelf ? <span className="shrink-0 text-sm/5 text-fg-muted">(you)</span> : null}
        </div>
        <TruncatedListLine className={ROSTER_SUB_CLASS} handle={nameHint} text={member.email} />
      </div>

      <div className={cn(ROSTER_ROLE_CLASS, canManage && !showRemove && ROSTER_ACTION_GAP_CLASS)}>
        {showRoleSelect && isAssignable(member.role) ? (
          <RoleSelect
            aria-label={`Role for ${member.name}`}
            disabled={changeRole.isPending}
            onChange={handleRoleChange}
            value={member.role}
          />
        ) : (
          <RoleBadge role={member.role} />
        )}
      </div>

      {showRemove ? (
        <div className={ROSTER_ACTION_CLASS}>
          <RowActionsMenu actionHint={actionHint} name={member.name}>
            {(choose) => (
              <MenuItem onClick={choose(() => onRemove(member))} tone="danger">
                <UserMinusIcon />
                Remove member
              </MenuItem>
            )}
          </RowActionsMenu>
        </div>
      ) : null}

      {showLeave ? (
        <div className="flex max-md:basis-full max-md:pt-2 max-md:pl-11.5 md:justify-end">
          <LeaveOrganizationButton organizationId={organizationId} />
        </div>
      ) : null}
    </li>
  );
}
