"use client";

import { ClockIcon } from "@heroicons/react/24/outline";
import { Button, Text } from "@huglead/ui";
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
    <div className="flex items-start gap-3 bg-warning-note px-4 py-3.5 sm:items-center sm:gap-3.25 sm:px-5.5">
      <ClockIcon aria-hidden="true" className="size-5 shrink-0 text-warning-ink" />

      <div className="flex min-w-0 grow flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-3.25">
        <div className="flex min-w-0 flex-1 flex-col gap-0.25">
          <Text className="text-row/5 font-semibold text-warning-ink">{summary.title}</Text>
          <Text className="text-pretty text-warning-ink">{summary.detail}</Text>
        </div>

        {canManage ? (
          <Button color="neutral" disabled={pending} onClick={onCancel} size="sm" variant="outline">
            {pending ? "Canceling…" : summary.cancelLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
