"use client";

import { ClockIcon } from "@heroicons/react/24/outline";
import { Button, cn } from "@huglead/ui";
import { useRetrySetup } from "../../../hooks/useRetrySetup";
import { canManageOrganization } from "../../../lib/organization-permissions";
import { setupRetryAnswer } from "../../../lib/setup-retry";
import { useActiveOrganization } from "../../../providers/ActiveOrganizationProvider";
import { EmptyState } from "../../EmptyState";
import { Note } from "../../Note";

const TITLE = "Setup is taking longer than it should";
const REASON =
  "The problem is on our side, not with your details. We keep trying, and you don't need to do anything.";

interface SetupDelayedProps {
  as: "note" | "page";
}

export function SetupDelayed({ as }: Readonly<SetupDelayedProps>) {
  const { id, viewerRole } = useActiveOrganization();
  const { data: retry, isError, isPending, mutate } = useRetrySetup(id);
  const isNote = as === "note";
  const body = setupRetryAnswer(retry) ?? REASON;
  const canRetry = canManageOrganization(viewerRole) && retry?.status !== "limit_reached";
  const action = canRetry ? (
    <Button
      className={cn(isNote && "max-sm:w-full")}
      color="neutral"
      onClick={() => mutate()}
      size={isNote ? "sm" : "md"}
      status={isPending ? "pending" : isError ? "error" : "idle"}
      variant="outline"
    >
      Try again
    </Button>
  ) : undefined;

  return (
    <div role="status">
      {isNote ? (
        <Note
          action={action}
          className="mb-3.5 max-sm:flex-wrap max-sm:items-start"
          icon={ClockIcon}
          tone="warning"
        >
          {TITLE}. {body}
        </Note>
      ) : (
        <EmptyState action={action} body={body} icon={ClockIcon} title={TITLE} />
      )}
    </div>
  );
}
