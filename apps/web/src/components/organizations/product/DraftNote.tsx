import { cn, Text } from "@huglead/ui";
import type { ComponentType, ReactNode } from "react";

interface DraftNoteProps {
  action: ReactNode;
  icon: ComponentType<{ className?: string }>;
  isProblem?: boolean;
  text: string;
  title?: string;
}

export function DraftNote({
  action,
  icon: Icon,
  isProblem = false,
  text,
  title,
}: Readonly<DraftNoteProps>) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-2.75 gap-y-2.5 rounded-note pr-3 pl-3.5",
        title === undefined ? "py-2.5" : "py-4",
        isProblem ? "bg-warning-note text-warning-ink" : "bg-accent-wash text-accent-ink",
      )}
    >
      <Icon className="size-4.75 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {title === undefined ? null : (
          <Text className="text-row/5 font-semibold text-current">{title}</Text>
        )}
        <Text className="text-pretty wrap-anywhere text-current" role="status">
          {text}
        </Text>
      </div>
      {action}
    </div>
  );
}
