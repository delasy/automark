import { cn, Link } from "@huglead/ui";
import { LogoLockup } from "../LogoLockup";

const BRAND_ROW_CLASS = cn("flex h-11 shrink-0 items-center self-start px-2.5");
const WORDMARK_CLASS = cn("h-7");

interface SidebarBrandProps {
  href: string;
  onNavigate: () => void;
}

export function SidebarBrand({ href, onNavigate }: Readonly<SidebarBrandProps>) {
  return (
    <Link
      aria-label="Huglead home"
      className={cn(
        BRAND_ROW_CLASS,
        "rounded-control focus-visible:outline-2 focus-visible:-outline-offset-2",
        "focus-visible:outline-accent",
      )}
      href={href}
      onClick={onNavigate}
    >
      <LogoLockup className={WORDMARK_CLASS} />
    </Link>
  );
}

export function SidebarBrandSkeleton() {
  return (
    <div className={BRAND_ROW_CLASS}>
      <LogoLockup className={WORDMARK_CLASS} />
    </div>
  );
}
