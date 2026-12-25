import { cn, Link } from "@huglead/ui";
import { JumpNav } from "../marketing/JumpNav";
import { SITE_MAIN_ID, siteLinkFocusClassName } from "./site-nav.constant";

export function SkipToContent() {
  return (
    <JumpNav aria-label="Skip links">
      <Link
        className={cn(
          "sr-only hover:no-underline focus:not-sr-only focus:fixed focus:top-3 focus:left-3",
          "focus:z-50 focus:rounded-control focus:bg-bg focus:px-3.5 focus:py-2 focus:text-sm/5",
          "focus:font-medium focus:text-fg focus:shadow-control",
          siteLinkFocusClassName,
        )}
        href={`#${SITE_MAIN_ID}`}
      >
        Skip to content
      </Link>
    </JumpNav>
  );
}
