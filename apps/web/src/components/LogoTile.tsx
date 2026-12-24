import { cn, Logo } from "@huglead/ui";

interface LogoTileProps {
  className?: string;
}

export function LogoTile({ className }: Readonly<LogoTileProps>) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-[28%] bg-accent",
        className,
      )}
    >
      <Logo className="size-[68%] text-white" />
    </span>
  );
}
