import { routes } from "@automark/shared/constants";
import { cn, Link } from "@automark/ui";
import type { ReactNode } from "react";
import { LogoLockup } from "../LogoLockup";
import { AuthMotionProvider } from "./AuthMotionProvider";

interface AuthShellProps {
  children: ReactNode;
}

export function AuthShell({ children }: Readonly<AuthShellProps>) {
  return (
    <main className="relative min-h-screen overflow-x-hidden bg-bg text-fg">
      <Link
        aria-label="Automark home"
        className="absolute top-6 left-6 z-20 flex items-center lg:top-8 lg:left-8"
        href={routes.home}
      >
        <LogoLockup />
      </Link>

      <section
        className={cn(
          "relative z-10 flex min-h-screen flex-col items-center justify-center px-6 pt-24",
          "pb-[calc(3rem+var(--consent-height,0px))] sm:px-10 lg:pb-12",
        )}
      >
        <div className="w-full max-w-[360px]">
          <AuthMotionProvider>{children}</AuthMotionProvider>
        </div>
      </section>
    </main>
  );
}
