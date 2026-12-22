"use client";

import { ActionHint, cn } from "@automark/ui";
import { useTruncatedText } from "../hooks/useTruncatedText";
import { ListHintTrigger, type ListHintHandle } from "./ListHint";

interface TruncatedLineProps {
  className?: string;
  text: string;
}

interface TruncatedListLineProps {
  className?: string;
  clamp?: boolean;
  handle: ListHintHandle;
  hint?: string;
  text: string;
  wrapperClassName?: string;
}

export function TruncatedLine({ className, text }: Readonly<TruncatedLineProps>) {
  const { ref, truncated } = useTruncatedText<HTMLSpanElement>(text);

  return (
    <ActionHint className="flex min-w-0" hint={truncated ? text : null}>
      <span className={cn("min-w-0 truncate", className)} data-truncates="" ref={ref}>
        {text}
      </span>
    </ActionHint>
  );
}

export function TruncatedListLine({
  className,
  clamp = false,
  handle,
  hint,
  text,
  wrapperClassName,
}: Readonly<TruncatedListLineProps>) {
  return (
    <span className={cn("flex min-w-0", wrapperClassName)}>
      <ListHintTrigger className="min-w-0" handle={handle} hint={hint ?? text}>
        <span
          className={cn("min-w-0", clamp ? "line-clamp-1 break-all" : "truncate", className)}
          data-truncates={clamp ? "lines" : ""}
        >
          {text}
        </span>
      </ListHintTrigger>
    </span>
  );
}
