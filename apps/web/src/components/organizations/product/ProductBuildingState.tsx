import { Heading, Text } from "@huglead/ui";
import { LoadingRing } from "../../LoadingRing";

export function ProductBuildingState() {
  return (
    <div
      className="flex flex-col items-center rounded-panel bg-bg px-6 py-12 text-center shadow-panel"
      role="status"
    >
      <LoadingRing />
      <Heading className="mt-4.5 text-lead/5.75" level={4}>
        Getting to know your product
      </Heading>
      <Text className="mt-1.5 max-w-104 text-row/5.25 text-balance text-fg-muted">
        This takes a few minutes. The settings open here as soon as it's done.
      </Text>
    </div>
  );
}
