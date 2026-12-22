import { Heading, Text } from "@automark/ui";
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
    <div className="flex flex-col items-center gap-5 rounded-xl px-6 py-12 text-center inset-ring inset-ring-border">
      <span className="grid size-10 place-items-center rounded-card bg-bg-hover text-fg-muted inset-ring inset-ring-border">
        <Icon className="size-5" />
      </span>

      <div className="flex flex-col items-center gap-1.5">
        <Heading className="text-base/5" level={4}>
          {title}
        </Heading>
        <Text className="max-w-104 text-sm/5 text-balance text-fg-muted">{body}</Text>
      </div>

      {action}
    </div>
  );
}
