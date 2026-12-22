"use client";

import { Button, cn, Text } from "@automark/ui";
import { ClockIcon } from "@heroicons/react/24/outline";
import { PLAN_ROW_SPLIT_CLASS } from "./plan-card-styles";
import type { PendingChangeSummary } from "./plan.util";

interface PendingChangeNoticeProps {
  canManage: boolean;
  onCancel: () => void;
  pending: boolean;
  summary: PendingChangeSummary;
}

export function PendingChangeNotice({
  canManage,
  onCancel,
  pending,
  summary,
}: Readonly<PendingChangeNoticeProps>) {
  return (
    <div className="flex items-start gap-2 p-4">
      <ClockIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fg-muted" />

      <div className={cn("flex min-w-0 grow flex-col items-start gap-3", PLAN_ROW_SPLIT_CLASS)}>
        <div className="flex min-w-0 flex-col gap-1">
          <Text className="text-sm font-medium text-fg">{summary.title}</Text>
          <Text className="text-sm text-fg-muted">{summary.detail}</Text>
        </div>

        {canManage ? (
          <Button
            className="shrink-0"
            color="neutral"
            disabled={pending}
            onClick={onCancel}
            size="sm"
            variant="outline"
          >
            {pending ? "Canceling…" : summary.cancelLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
