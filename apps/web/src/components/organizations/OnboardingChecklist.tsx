import { CheckIcon } from "@heroicons/react/24/outline";
import { cn, Text } from "@huglead/ui";
import type { ProgressLine, ProgressLineState } from "../../lib/progress-line";
import { LoadingRing } from "../LoadingRing";

const STATE_NAMES: Readonly<Record<ProgressLineState, string>> = {
  active: "in progress",
  done: "done",
  waiting: "not started",
};

interface ChecklistIconProps {
  state: ProgressLineState;
}

function ChecklistIcon({ state }: Readonly<ChecklistIconProps>) {
  switch (state) {
    case "active":
      return <LoadingRing size="sm" />;
    case "done":
      return (
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-success text-bg">
          <CheckIcon className="size-3" strokeWidth={3} />
        </span>
      );
    case "waiting":
      return (
        <span className="size-5 shrink-0 rounded-full inset-ring-[1.5px] inset-ring-border-strong" />
      );
  }
}

interface OnboardingChecklistProps {
  lines: readonly ProgressLine[];
}

export function OnboardingChecklist({ lines }: Readonly<OnboardingChecklistProps>) {
  return (
    <ul className="flex flex-col gap-4">
      {lines.map(({ detail, label, state }) => (
        <li aria-atomic="true" className="flex items-center gap-3" key={label}>
          <ChecklistIcon state={state} />
          <Text
            as="span"
            className={cn(
              "min-w-0 text-card/5.5 font-medium",
              state === "waiting" ? "text-fg-muted" : null,
            )}
          >
            {label}
            <span className="sr-only">, {STATE_NAMES[state]}</span>
          </Text>
          {detail === undefined ? null : (
            <Text
              as="span"
              className="ml-auto shrink-0 text-sm/5.5 whitespace-nowrap text-fg-soft tabular-nums"
            >
              {detail}
            </Text>
          )}
        </li>
      ))}
    </ul>
  );
}
