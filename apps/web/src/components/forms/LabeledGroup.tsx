import { cn, RequiredMark, Text } from "@huglead/ui";
import { useId, type ReactNode, type Ref } from "react";

interface LabeledGroupProps {
  children: ReactNode;
  className?: string;
  describedBy?: string;
  label: ReactNode;
  ref?: Ref<HTMLDivElement>;
  required?: boolean;
  status?: ReactNode;
}

export function LabeledGroup({
  children,
  className,
  describedBy,
  label,
  ref,
  required = false,
  status,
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
      <div className="flex items-center justify-between gap-3" data-group-label="">
        <div className="text-label/5 font-medium text-fg-soft">
          <Text as="span" className="text-label/5 font-medium text-fg-soft" id={labelId}>
            {label}
          </Text>
          {required ? <RequiredMark /> : null}
        </div>
        {status}
      </div>
      {children}
    </div>
  );
}
