import { LockClosedIcon } from "@heroicons/react/24/outline";
import { Heading, Text } from "@huglead/ui";
import type { ReactNode } from "react";

interface AccessLockedNoticeProps {
  children: ReactNode;
  heading: string;
  reason: ReactNode;
}

export function AccessLockedNotice({
  children,
  heading,
  reason,
}: Readonly<AccessLockedNoticeProps>) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-panel bg-bg px-6 py-16 text-center shadow-panel">
      <span className="flex size-11 items-center justify-center rounded-card bg-accent-wash">
        <LockClosedIcon className="size-5.5 text-accent" />
      </span>
      <div className="flex flex-col gap-1.5">
        <Heading level={2}>{heading}</Heading>
        <Text className="text-fg-muted">{reason}</Text>
      </div>
      {children}
    </div>
  );
}
