import { cn } from "@huglead/ui";
import { UNKNOWN } from "../../lib/lead-labels";

interface MaybeUnknownProps {
  className?: string;
  value: string | null;
}

export function MaybeUnknown({ className, value }: Readonly<MaybeUnknownProps>) {
  return (
    <span className={cn(className, value === null ? "text-fg-subtle" : null)}>
      {value ?? UNKNOWN}
    </span>
  );
}
