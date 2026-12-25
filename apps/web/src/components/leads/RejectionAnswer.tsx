import { BuildingOffice2Icon, MapPinIcon, UserIcon } from "@heroicons/react/24/outline";
import { type LeadHeadDto, type RejectionCode, RejectionCodeSchema } from "@huglead/shared/dtos";
import { Button, Chip, cn, Text } from "@huglead/ui";
import type { ChangeLead } from "../../hooks/useChangeLead";
import { rejectionLabels } from "../../lib/changed-leads";

interface RejectionAnswerProps {
  changeLead: ChangeLead;
  lead: Pick<LeadHeadDto, "name" | "rejectionCode">;
  onUndone: () => void;
}

const REASON_ICONS: Record<RejectionCode, typeof UserIcon> = {
  wrong_role: UserIcon,
  wrong_industry: BuildingOffice2Icon,
  wrong_location: MapPinIcon,
};

export function RejectionAnswer({
  changeLead: { change, pendingReason, statusOf },
  lead: { name, rejectionCode },
  onUndone,
}: Readonly<RejectionAnswerProps>) {
  const chosen = pendingReason === undefined ? rejectionCode : pendingReason;
  const failed = statusOf("reject") === "error";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div aria-label={`Why ${name ?? "this lead"} is not a fit`} className="contents" role="group">
        {RejectionCodeSchema.options.map((reason) => {
          const Icon = REASON_ICONS[reason];
          const isChosen = reason === chosen;

          return (
            <Chip
              aria-pressed={isChosen}
              color={isChosen ? "accent" : "neutral"}
              key={reason}
              onClick={() => change({ reason: isChosen ? null : reason, type: "reject" })}
            >
              <Icon aria-hidden="true" />
              {rejectionLabels[reason]}
            </Chip>
          );
        })}
      </div>
      <Button
        color="neutral"
        failedLabel="Try again"
        onClick={() => change({ type: "undo_rejection" }, { onSuccess: onUndone })}
        size="xs"
        status={statusOf("undo_rejection")}
        variant="plain"
      >
        Undo
      </Button>
      <Text className={cn(failed ? "text-fg-soft" : "sr-only")} role="status">
        {failed ? "The reason wasn't saved. Try again." : ""}
      </Text>
    </div>
  );
}
