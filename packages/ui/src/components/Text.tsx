import NextLink from "next/link";
import type { AnchorHTMLAttributes, ComponentPropsWithoutRef } from "react";
import { cn } from "../utils.js";

export type TextElement = "div" | "p" | "span";

export type TextProps = ComponentPropsWithoutRef<"p"> & {
  as?: TextElement;
};

export function Text({ as, className, ...props }: Readonly<TextProps>) {
  const Tag = as ?? "p";
  return <Tag className={cn("text-sm/5 text-fg", className)} {...props} />;
}

export interface TextLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
}

export function TextLink({ href, className, ...props }: TextLinkProps) {
  return (
    <NextLink
      href={href}
      className={cn(
        "font-medium text-accent underline decoration-transparent decoration-1 underline-offset-3",
        "hover:decoration-current",
        "transition-[text-decoration-color] duration-150 ease-quick",
        className,
      )}
      {...props}
    />
  );
}

export function Strong({ className, ...props }: ComponentPropsWithoutRef<"strong">) {
  return <strong className={cn("font-semibold text-fg", className)} {...props} />;
}

export function Code({ className, ...props }: ComponentPropsWithoutRef<"code">) {
  return (
    <code
      className={cn(
        "rounded-chip bg-bg-hover px-1.25 py-px font-mono text-chip text-fg",
        className,
      )}
      {...props}
    />
  );
}
