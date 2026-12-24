import { cn } from "@huglead/ui";
import type { ReactNode } from "react";

export interface MetaItem {
  content: ReactNode;
  key: string;
}

interface MetaLineProps {
  className?: string;
  items: readonly MetaItem[];
}

export function MetaLine({ className, items }: Readonly<MetaLineProps>) {
  return (
    <span className={cn("min-w-0 overflow-hidden text-sm/5 text-fg-muted", className)}>
      <span className="-ml-5 flex flex-wrap gap-y-1">
        {items.map((item, index) => (
          <span className={cn("flex min-w-0", index === 0 ? "ml-5" : null)} key={item.key}>
            {index === 0 ? null : (
              <span
                aria-hidden="true"
                className="w-5 shrink-0 text-center font-bold text-control-dashed"
              >
                ·
              </span>
            )}
            <span className="min-w-0 wrap-break-word">{item.content}</span>
          </span>
        ))}
      </span>
    </span>
  );
}
