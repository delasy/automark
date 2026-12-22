import type { HTMLAttributes, LabelHTMLAttributes } from "react";
import { cn } from "../utils.js";

export type MonoLabelElement = "div" | "span" | "label";

export type MonoLabelProps = HTMLAttributes<HTMLElement> & {
  as?: MonoLabelElement;
  htmlFor?: LabelHTMLAttributes<HTMLLabelElement>["htmlFor"];
};

export function MonoLabel({ as, className, htmlFor, ...props }: Readonly<MonoLabelProps>) {
  const mergedClassName = cn(
    "font-mono text-label/4 font-medium tracking-label text-fg-muted",
    className,
  );

  switch (as) {
    case "span":
      return <span className={mergedClassName} {...props} />;
    case "label":
      return <label className={mergedClassName} htmlFor={htmlFor} {...props} />;
    default:
      return <div className={mergedClassName} {...props} />;
  }
}
