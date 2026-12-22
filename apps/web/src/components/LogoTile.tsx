import { cn, Logo } from "@automark/ui";

interface LogoTileProps {
  className?: string;
}

export function LogoTile({ className }: Readonly<LogoTileProps>) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-3.5 shrink-0 items-center justify-center rounded-[22%] bg-accent",
        className,
      )}
    >
      <Logo className="size-5/7 text-white" />
    </span>
  );
}
