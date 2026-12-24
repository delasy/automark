import { cn, Wordmark } from "@huglead/ui";

interface LogoLockupProps {
  className?: string;
}

export function LogoLockup({ className }: Readonly<LogoLockupProps>) {
  return <Wordmark className={cn("text-fg", className)} />;
}
