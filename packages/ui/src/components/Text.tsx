import type { ComponentPropsWithoutRef } from "react";
import { cn } from "../utils.js";

export type TextElement = "div" | "p" | "span";

export type TextProps = ComponentPropsWithoutRef<"p"> & {
  as?: TextElement;
};

export function Text({ as, className, ...props }: Readonly<TextProps>) {
  const Tag = as ?? "p";
  return <Tag className={cn("text-sm/5 text-fg", className)} {...props} />;
}
