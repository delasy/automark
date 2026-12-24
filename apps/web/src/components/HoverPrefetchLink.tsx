"use client";

import type { LinkProps } from "@huglead/ui";
import { Link } from "@huglead/ui";
import { useRouter } from "next/navigation";

type HoverPrefetchLinkProps = Omit<LinkProps, "href" | "onFocus" | "onMouseEnter" | "prefetch"> & {
  href: string;
};

export function HoverPrefetchLink({ href, ...props }: Readonly<HoverPrefetchLinkProps>) {
  const router = useRouter();

  return (
    <Link
      {...props}
      href={href}
      onFocus={() => router.prefetch(href)}
      onMouseEnter={() => router.prefetch(href)}
      prefetch={false}
    />
  );
}
