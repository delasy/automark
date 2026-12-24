"use client";

import NextLink, { type LinkProps as NextLinkProps } from "next/link";
import { type AnchorHTMLAttributes, type Ref } from "react";
import { cn } from "../utils.js";
import { useUiScope } from "./UiScope.js";

export type LinkProps = NextLinkProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof NextLinkProps> & {
    ref?: Ref<HTMLAnchorElement>;
  };

export function Link({ className, prefetch, ref, ...props }: Readonly<LinkProps>) {
  const { linkPrefetch } = useUiScope();

  return (
    <NextLink
      ref={ref}
      className={cn("text-accent underline-offset-3 hover:underline", className)}
      prefetch={linkPrefetch ? prefetch : false}
      {...props}
    />
  );
}
