import { cn } from "@automark/ui";
import { marketingSurfaceClassName } from "./marketing-surface.constant";

export const marketingPlanCardClassName = cn(
  marketingSurfaceClassName,
  "flex flex-col p-5 lg:p-6",
  "[&_.font-display]:font-sans [&_.font-display]:font-semibold",
);
