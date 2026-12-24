import { routes } from "@huglead/shared/constants";
import { cn, Heading, Link, Text } from "@huglead/ui";
import { LogoTile } from "../LogoTile";

export function TeamGateEmptyState() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-8">
      <div
        className={cn(
          "flex w-full max-w-115 flex-col items-center rounded-auth bg-bg px-5.5 py-8 text-center",
          "shadow-popover sm:px-9 sm:py-10",
        )}
      >
        <LogoTile className="size-12" />
        <Heading className="mt-5 text-heading-24" level={1}>
          Team not available
        </Heading>
        <Text className="mt-2 mb-5.5 text-card/5.75 text-pretty text-fg-muted">
          This team is not one of yours, or it is no longer reachable with your account.
        </Text>
        <Link className="text-card/5 font-medium" href={routes.dashboard}>
          Go to your dashboard
        </Link>
      </div>
    </main>
  );
}
