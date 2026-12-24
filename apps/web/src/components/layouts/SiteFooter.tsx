import { routes } from "@huglead/shared/constants";
import { cn } from "@huglead/ui";
import { CookieSettingsLink } from "../consent/CookieSettingsLink";
import { CopyrightYear } from "../CopyrightYear";
import { HoverPrefetchLink } from "../HoverPrefetchLink";
import {
  marketingContainerClassName,
  marketingPhoneTargetClassName,
} from "../marketing/marketing-layout.constant";
import { siteLinkFocusClassName, type SiteNavLink } from "./site-nav.constant";

const FOOTER_LINKS: ReadonlyArray<SiteNavLink> = [
  { href: routes.pricing, label: "Pricing" },
  { href: routes.privacy, label: "Privacy" },
  { href: routes.terms, label: "Terms" },
  { href: routes.refunds, label: "Refunds" },
  { href: routes.changelog, label: "Changelog" },
];

const FOOTER_LINK_CLASS_NAME = cn(
  "rounded-sm text-sm/5 text-fg-soft transition-colors duration-150 ease-quick",
  "hover:text-fg hover:no-underline",
  "max-sm:inline-flex max-sm:items-center",
  marketingPhoneTargetClassName,
  siteLinkFocusClassName,
);

export function SiteFooter() {
  return (
    <footer className={marketingContainerClassName} id="footer">
      <div
        className={cn(
          "flex min-h-19 flex-col items-start gap-x-6 gap-y-2 border-t border-border-sky py-5",
          "text-sm/5 text-fg-muted sm:flex-row sm:items-center sm:justify-between",
        )}
      >
        <span>
          © <CopyrightYear /> Huglead
        </span>

        <nav aria-label="Footer">
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-1">
            {FOOTER_LINKS.map((link) => (
              <li key={link.href}>
                <HoverPrefetchLink className={FOOTER_LINK_CLASS_NAME} href={link.href}>
                  {link.label}
                </HoverPrefetchLink>
              </li>
            ))}
            <li>
              <CookieSettingsLink
                className={cn("text-fg-soft hover:text-fg", marketingPhoneTargetClassName)}
              >
                Cookie settings
              </CookieSettingsLink>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
