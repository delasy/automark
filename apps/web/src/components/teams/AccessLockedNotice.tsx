import { Heading, Text } from "@automark/ui";
import { LockClosedIcon } from "@heroicons/react/24/outline";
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
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 py-16 text-center">
      <span className="flex size-11 items-center justify-center rounded-lg bg-bg-elevated inset-ring inset-ring-border">
        <LockClosedIcon className="size-5 text-fg-muted" />
      </span>
      <div className="flex flex-col gap-1.5">
        <Heading level={2}>{heading}</Heading>
        <Text className="text-fg-muted">{reason}</Text>
      </div>
      {children}
    </div>
  );
}
