import { routes } from "@huglead/shared/constants";
import { Heading, Link, Text } from "@huglead/ui";

export function TeamGateEmptyState() {
  return (
    <div className="flex h-full items-center justify-center px-6 py-8">
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <div className="flex flex-col items-center gap-1.5">
          <Heading level={5}>Team not available</Heading>
          <Text className="text-fg-soft">
            This team is not one of yours, or it is no longer reachable with your account.
          </Text>
        </div>
        <Link className="text-sm/5 font-medium" href={routes.dashboard}>
          Go to your dashboard
        </Link>
      </div>
    </div>
  );
}
