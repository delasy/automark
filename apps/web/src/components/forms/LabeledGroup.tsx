import { cn, Text } from "@huglead/ui";
import { useId, type ReactNode, type Ref } from "react";

interface LabeledGroupProps {
  children: ReactNode;
  className?: string;
  describedBy?: string;
  label: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

export function LabeledGroup({
  children,
  className,
  describedBy,
  label,
  ref,
}: Readonly<LabeledGroupProps>) {
  const labelId = useId();

  return (
    <div
      aria-describedby={describedBy}
      aria-labelledby={labelId}
      className={cn("flex min-w-0 flex-col gap-2 outline-none", className)}
      ref={ref}
      role="group"
      tabIndex={-1}
    >
      <Text
        as="span"
        className="text-label/5 font-medium text-fg-soft"
        data-group-label=""
        id={labelId}
      >
        {label}
      </Text>
      {children}
    </div>
  );
}
