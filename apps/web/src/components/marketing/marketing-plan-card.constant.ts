import { cn } from "@huglead/ui";
import { marketingSurfaceClassName } from "./marketing-surface.constant";

export const marketingPlanCardClassName = cn(
  marketingSurfaceClassName,
  "flex flex-col rounded-dialog p-5 md:rounded-feature md:p-7",
);

export const marketingFeaturedPlanCardClassName = cn(
  marketingPlanCardClassName,
  "bg-accent bg-linear-160/srgb from-accent-lift to-accent to-55% shadow-feature",
);
