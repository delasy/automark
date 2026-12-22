import { cn } from "@automark/ui";
import { CheckIcon, EnvelopeOpenIcon } from "@heroicons/react/24/outline";

type AuthBadgeKind = "check" | "mail-open";

interface AuthBadgeIconProps {
  kind: AuthBadgeKind;
}

export function AuthBadgeIcon({ kind }: Readonly<AuthBadgeIconProps>) {
  return (
    <span
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-full",
        "bg-accent-tint text-accent-ink inset-ring inset-ring-accent-line",
      )}
    >
      {kind === "check" ? (
        <CheckIcon className="size-[18px]" />
      ) : (
        <EnvelopeOpenIcon className="size-[18px]" />
      )}
    </span>
  );
}
