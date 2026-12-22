import { UsersIcon } from "@heroicons/react/24/outline";
import { EmptyState } from "../../EmptyState";

export function RosterEmptyState() {
  return (
    <EmptyState
      body="Invite teammates by email to give them access to this team."
      icon={UsersIcon}
      title="No members"
    />
  );
}
