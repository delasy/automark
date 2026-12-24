import { Text } from "@huglead/ui";
import { LoadingRing } from "../LoadingRing";

export function PaddleCheckoutLoading() {
  return (
    <div className="flex min-h-112.5 flex-col items-center justify-center gap-4">
      <LoadingRing />
      <Text className="text-card/5.5 font-medium text-fg-soft">Loading checkout…</Text>
    </div>
  );
}
