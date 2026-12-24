import { cn } from "@huglead/ui";
import { marketingSurfaceClassName } from "./marketing-surface.constant";

export const marketingPlanCardClassName = cn(
  marketingSurfaceClassName,
  "flex flex-col rounded-dialog p-5 md:rounded-feature md:p-7",
);
