import type { ComponentProps } from "react";
import { cn } from "../utils.js";

type Level = 1 | 2 | 3 | 4 | 5 | 6;

export type HeadingProps = Omit<ComponentProps<"h1">, "color"> & { level: Level };

const sizeByLevel: Record<Level, string> = {
  1: cn("font-display text-3xl/9 font-medium tracking-tight"),
  2: cn("font-display text-2xl/8 font-medium tracking-tight"),
  3: cn("font-display text-xl/7 font-medium tracking-display"),
  4: cn("text-lg/6 font-semibold tracking-title"),
  5: cn("text-base/6 font-semibold tracking-snug"),
  6: cn("text-sm/5 font-semibold"),
};

export function Heading({ level, className, ...props }: HeadingProps) {
  const Tag = `h${level}` as const;

  return <Tag className={cn("text-fg", sizeByLevel[level], className)} {...props} />;
}

export function Subheading({ level, className, ...props }: HeadingProps) {
  const Tag = `h${level}` as const;

  return <Tag className={cn("text-base font-medium text-fg", className)} {...props} />;
}
