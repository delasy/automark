import { Heading, Text } from "@huglead/ui";
import type { ComponentType, ReactNode, SVGProps } from "react";

type EmptyStateIcon = ComponentType<SVGProps<SVGSVGElement>>;

interface EmptyStateProps {
  action?: ReactNode;
  body: string;
  icon: EmptyStateIcon;
  title: string;
}

export function EmptyState({ action, body, icon: Icon, title }: Readonly<EmptyStateProps>) {
  return (
    <div className="flex flex-col items-center rounded-panel bg-bg px-6 py-12 text-center shadow-panel">
      <span className="mb-4.5 flex size-14 items-center justify-center rounded-dialog bg-accent-wash">
        <Icon className="size-6.75 text-accent" />
      </span>

      <Heading className="text-lead/5.75" level={4}>
        {title}
      </Heading>
      <Text className="mt-1.5 max-w-104 text-row/5.25 text-balance text-fg-muted">{body}</Text>

      {action === undefined ? null : <div className="mt-5">{action}</div>}
    </div>
  );
}
