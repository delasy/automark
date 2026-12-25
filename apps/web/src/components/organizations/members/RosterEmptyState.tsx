import { UsersIcon } from "@heroicons/react/24/outline";
import { EmptyState } from "../../EmptyState";

export function RosterEmptyState() {
  return (
    <EmptyState
      body="Invite people by email to give them access to this organization."
      icon={UsersIcon}
      title="No members"
    />
  );
}
