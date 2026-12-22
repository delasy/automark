import { routes } from "@automark/shared/constants";
import { cn, Link } from "@automark/ui";
import type { ReactNode } from "react";
import { LogoLockup } from "../LogoLockup";

interface InviteShellProps {
  children: ReactNode;
}

export function InviteShell({ children }: Readonly<InviteShellProps>) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-6 py-16 text-fg">
      <Link aria-label="Automark home" className="mb-8 flex items-center" href={routes.home}>
        <LogoLockup />
      </Link>

      <div
        className={cn(
          "flex w-full max-w-md flex-col gap-5 rounded-card inset-ring inset-ring-border",
          "bg-bg-elevated p-5",
        )}
      >
        {children}
      </div>
    </main>
  );
}
