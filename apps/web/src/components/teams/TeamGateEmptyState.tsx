import { routes } from "@huglead/shared/constants";
import { Heading, Link, Text } from "@huglead/ui";

export function TeamGateEmptyState() {
  return (
    <div className="flex h-full items-center justify-center bg-bg-elevated px-6 py-8">
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <div className="flex flex-col items-center gap-1.5">
          <Heading level={5}>Page not available</Heading>
          <Text className="text-sm text-fg-muted">Your account can&apos;t open this page.</Text>
        </div>
        <Link href={routes.dashboard}>Continue to Huglead</Link>
      </div>
    </div>
  );
}
