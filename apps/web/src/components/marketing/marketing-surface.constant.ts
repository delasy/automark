import { cn } from "@automark/ui";

const marketingGlassFillClassName = cn(
  "bg-glass backdrop-blur-md",
  "not-supports-[backdrop-filter:blur(1px)]:bg-bg-elevated",
  "[@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none",
);

export const marketingSurfaceClassName = cn(
  "rounded-lg inset-ring inset-ring-border",
  marketingGlassFillClassName,
);
