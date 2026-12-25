import { LockClosedIcon } from "@heroicons/react/24/outline";
import { cn, Heading, Text } from "@huglead/ui";
import type { ReactNode } from "react";

interface AccessLockedNoticeProps {
  children?: ReactNode;
  heading: string;
  reason: ReactNode;
}

export function AccessLockedNotice({
  children,
  heading,
  reason,
}: Readonly<AccessLockedNoticeProps>) {
  return (
    <div
      className={cn(
        "flex min-h-140 flex-col items-center justify-center rounded-panel bg-bg px-6 py-12",
        "text-center shadow-panel",
      )}
    >
      <span className="mb-4.5 flex size-14 items-center justify-center rounded-dialog bg-accent-wash">
        <LockClosedIcon className="size-6.75 text-accent" />
      </span>
      <Heading className="text-title" level={2}>
        {heading}
      </Heading>
      <Text className="mt-1.5 text-card/5.5 text-fg-soft">{reason}</Text>
      {children}
    </div>
  );
}
