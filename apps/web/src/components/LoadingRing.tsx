import { cn } from "@huglead/ui";

type LoadingRingSize = "md" | "sm";

const sizeStyles: Readonly<Record<LoadingRingSize, string>> = {
  md: cn("size-7.5 border-4"),
  sm: cn("size-5 border-[2.5px]"),
};

interface LoadingRingProps {
  size?: LoadingRingSize;
}

export function LoadingRing({ size = "md" }: Readonly<LoadingRingProps>) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "shrink-0 animate-spinner rounded-full border-accent/22 border-t-accent",
        sizeStyles[size],
      )}
    />
  );
}
