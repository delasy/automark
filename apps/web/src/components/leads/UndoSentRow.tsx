"use client";

import { Button } from "@huglead/ui";
import type { ChangeLead } from "../../hooks/useChangeLead";

interface UndoSentRowProps {
  changeLead: ChangeLead;
}

export function UndoSentRow({ changeLead: { change, statusOf } }: Readonly<UndoSentRowProps>) {
  return (
    <div className="mt-3 flex items-center gap-1 text-dense/4.75 text-fg-muted">
      Not sent after all?
      <Button
        color="neutral"
        failedLabel="Try again"
        onClick={() => change({ type: "undo_sent" })}
        size="xs"
        status={statusOf("undo_sent")}
        variant="plain"
      >
        Undo
      </Button>
    </div>
  );
}
