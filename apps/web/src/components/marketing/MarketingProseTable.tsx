import { cn } from "@automark/ui";
import type { ReactNode } from "react";

interface MarketingProseTableProps {
  children?: ReactNode;
}

export function MarketingProseTable({ children }: Readonly<MarketingProseTableProps>) {
  return (
    <div className="my-6 overflow-x-auto">
      <table
        className={cn(
          "w-full border-collapse text-left text-sm/5",
          "[&_th]:border-b [&_th]:border-border [&_th]:py-2 [&_th]:pr-4 [&_th]:align-bottom",
          "[&_th]:font-mono [&_th]:text-xs/4 [&_th]:font-medium [&_th]:text-fg-muted",
          "[&_td]:border-b [&_td]:border-border [&_td]:py-3 [&_td]:pr-4 [&_td]:align-top",
          "[&_td]:wrap-break-word [&_td]:text-fg [&_td:last-child]:pr-0 [&_th:last-child]:pr-0",
        )}
      >
        {children}
      </table>
    </div>
  );
}
