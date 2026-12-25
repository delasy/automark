import { emails, GITHUB_REPOSITORY_URL, routes } from "@huglead/shared/constants";
import { cn, Link, Text, Wordmark } from "@huglead/ui";
import type { ReactNode } from "react";
import { LANDING_FOOTER } from "../../content/marketing-copy";
import { CookieSettingsLink } from "../consent/CookieSettingsLink";
import { CopyrightYear } from "../CopyrightYear";
import { HoverPrefetchLink } from "../HoverPrefetchLink";
import { SITE_PRIMARY_LINKS, type SiteNavLink } from "../layouts/site-nav.constant";
import { FOOTER_PHOTO } from "./landing-photos";
import { LandingPhoto } from "./LandingPhoto";
import { LandingReveal } from "./LandingReveal";
import { WarmEdge } from "./WarmEdge";

interface FooterColumnProps {
  children: ReactNode;
  className?: string;
  id: string;
  title: string;
}

const LEGAL_LINKS: readonly SiteNavLink[] = [
  { href: routes.privacy, label: "Privacy" },
  { href: routes.terms, label: "Terms" },
  { href: routes.refunds, label: "Refunds" },
];

const CONTACT_EMAILS = [emails.hello, emails.support] as const;

/** As high as the step between two links, so there is no gap between their tap areas. */
const linkClassName = cn(
  "inline-flex h-11 items-center rounded-sm text-card/5.75 tracking-landing-ui lg:h-9.25",
  "text-landing-link-footer transition-colors duration-150 ease-quick",
  "hover:text-white hover:no-underline",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
);

function FooterColumn({ children, className, id, title }: Readonly<FooterColumnProps>) {
  return (
    <div className={className}>
      <Text className="text-card/5.75 font-medium tracking-landing-ui text-white" id={id}>
        {title}
      </Text>
      <ul aria-labelledby={id} className="mt-2.5 -mb-2.5 lg:mt-2.75 lg:-mb-1.75">
        {children}
      </ul>
    </div>
  );
}

/** The landing page's own footer: a night panel in front of the last ridges. */
export function LandingFooter() {
  return (
    <footer
      className={cn(
        "relative isolate overflow-clip bg-landing-ground px-5 pt-41.5 pb-5 sm:px-6 sm:pt-60",
        "sm:pb-8 lg:pt-84 lg:pb-12 xl:px-10",
      )}
      id="footer"
    >
      <div
        className={cn(
          "absolute top-0 left-1/2 -z-1 h-121.5 w-160 -translate-x-1/2",
          "mask-[linear-gradient(transparent,black_138px,black_274px,transparent_464px)]",
          "sm:left-[min(0px,50%-720px)] sm:aspect-1530/768 sm:h-full sm:w-auto sm:translate-x-0",
          "sm:mask-[linear-gradient(transparent,black_230px)] lg:h-auto lg:w-[max(1530px,100%)]",
        )}
      >
        <LandingPhoto alt="" photo={FOOTER_PHOTO} />
      </div>

      <LandingReveal>
        <div
          className={cn(
            "relative mx-auto flex max-w-300 flex-col gap-9 px-6 pt-9 pb-6",
            "rounded-landing-panel bg-linear-to-b from-landing-footer-top to-landing-footer-low",
            "shadow-landing-footer max-[22.5rem]:px-5 sm:gap-12 sm:rounded-landing-tile sm:p-10",
            "sm:pb-8 lg:min-h-96 lg:justify-between lg:px-13 lg:pt-13",
            "reveal-waiting:translate-y-6 reveal-shown:transition-[translate]",
            "reveal-shown:duration-500 reveal-shown:ease-arrival",
          )}
        >
          <div className="flex flex-col gap-9 sm:gap-12 lg:flex-row lg:justify-between lg:gap-10">
            <div className="flex flex-col gap-5 sm:gap-6 lg:max-w-100">
              <span className="flex text-white">
                <Wordmark className="h-11 sm:h-13" />
                <span className="sr-only">Huglead</span>
              </span>
              <Text
                className={cn(
                  "max-w-95 font-landing-light text-landing-21/7.25 font-light tracking-heading",
                  "text-landing-fg-footer max-[24rem]:text-pretty min-[30rem]:text-pretty",
                  "sm:text-2xl/8",
                )}
              >
                {LANDING_FOOTER.pitch}
              </Text>
            </div>

            <nav
              aria-label="Footer"
              className={cn(
                "grid grid-cols-[minmax(0,8.75rem)_minmax(0,1fr)] gap-x-3 gap-y-9",
                "sm:grid-cols-[8.75rem_9.375rem_10rem] sm:justify-between lg:shrink-0",
                "lg:justify-start lg:gap-x-10 lg:pt-2",
              )}
            >
              <FooterColumn id="footer-product" title="Product">
                {SITE_PRIMARY_LINKS.map(({ href, label }) => (
                  <li key={href}>
                    <HoverPrefetchLink className={linkClassName} href={href}>
                      {label}
                    </HoverPrefetchLink>
                  </li>
                ))}
                <li>
                  <Link
                    className={linkClassName}
                    href={GITHUB_REPOSITORY_URL}
                    rel="noopener"
                    target="_blank"
                  >
                    GitHub
                  </Link>
                </li>
              </FooterColumn>

              <FooterColumn id="footer-legal" title="Legal">
                {LEGAL_LINKS.map(({ href, label }) => (
                  <li key={href}>
                    <HoverPrefetchLink className={linkClassName} href={href}>
                      {label}
                    </HoverPrefetchLink>
                  </li>
                ))}
                <li>
                  <CookieSettingsLink className={linkClassName}>Cookie settings</CookieSettingsLink>
                </li>
              </FooterColumn>

              <FooterColumn className="max-sm:col-span-2" id="footer-contact" title="Contact">
                {CONTACT_EMAILS.map((email) => (
                  <li key={email}>
                    <Link className={linkClassName} href={`mailto:${email}`}>
                      {email}
                    </Link>
                  </li>
                ))}
              </FooterColumn>
            </nav>
          </div>

          <Text className="border-t border-white/14 pt-6 text-label/5 text-landing-link-footer">
            © <CopyrightYear /> Huglead · {LANDING_FOOTER.license}
          </Text>
          <WarmEdge className="inset-x-5 sm:inset-x-6" />
        </div>
      </LandingReveal>
    </footer>
  );
}
