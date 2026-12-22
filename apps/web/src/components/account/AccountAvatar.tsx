"use client";

import { profileImageSrc } from "@automark/shared/utils";
import { cn } from "@automark/ui";
import Image from "next/image";
import { initialsOf } from "../../lib/initials";

interface AccountAvatarProps {
  className?: string;
  decorative?: boolean;
  image: string | null | undefined;
  name: string;
  shape?: "round";
}

export function AccountAvatar({
  className,
  decorative = false,
  image,
  name,
  shape,
}: Readonly<AccountAvatarProps>) {
  const initials = initialsOf(name).toLowerCase();
  const shapeClass = cn(shape === "round" ? "rounded-full" : "rounded-lg");
  const src = profileImageSrc(image);

  if (src !== null) {
    return (
      <Image
        alt={decorative ? "" : name}
        className={cn(
          "flex-shrink-0 bg-bg-hover object-cover outline -outline-offset-1 outline-border",
          shapeClass,
          className,
        )}
        height={56}
        src={src}
        unoptimized
        width={56}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-grid flex-shrink-0 place-items-center bg-bg-hover inset-ring inset-ring-border",
        "font-mono text-xs font-medium text-fg lowercase",
        shapeClass,
        className,
      )}
    >
      <span className="[text-box:trim-both_cap_alphabetic]">{initials}</span>
    </span>
  );
}
