"use client";

import { routes } from "@huglead/shared/constants";
import { Button, cn, Link, Wordmark } from "@huglead/ui";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { LANDING_COPY } from "../../content/marketing-copy";
import { useScrolledPast } from "../../hooks/useScrolledPast";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { SITE_PRIMARY_LINKS } from "../layouts/site-nav.constant";
import { SiteNavLinkItem } from "../layouts/SiteNavLinkItem";
import { LandingHeaderMenu } from "./LandingHeaderMenu";

interface LandingHeaderProps {
  stars: ReactNode;
}

const BAR_AFTER_PX = 80;
const PHONE_HEADER_QUERY = "(width < 64rem)";

const TOP_PART = "top";
const PHONE_BAR_PART = "phone-bar";

const linkFocusClassName = cn(
  "focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-landing-focus",
);

const textLinkClassName = cn(
  "rounded-sm text-row/5.25 font-medium text-fg transition-colors duration-150 ease-quick",
  "hover:text-accent hover:no-underline",
  linkFocusClassName,
);

const topPartClassName = cn(
  "[transition:opacity_150ms_var(--ease-quick)_var(--fade-delay),visibility_150ms_linear_var(--fade-delay)]",
  "group-data-bar/header:invisible group-data-bar/header:opacity-0",
);

const phoneBarPartClassName = cn(
  "[transition:opacity_300ms_var(--ease-quick)_var(--move-delay),visibility_300ms_linear_var(--move-delay)]",
  "max-lg:invisible max-lg:opacity-0",
  "max-lg:group-data-bar/header:visible max-lg:group-data-bar/header:opacity-100",
);

function isPhoneHeader(): boolean {
  return window.matchMedia(PHONE_HEADER_QUERY).matches;
}

/**
 * One header in two shapes: a full row at the top of the page and, after 80px of scroll, a small
 * glass bar. The same elements move, so every link exists once. What leaves fades out first
 * (`--fade-delay`), then the rest moves together (`--move-delay`); at the top it plays in reverse.
 */
export function LandingHeader({ stars }: Readonly<LandingHeaderProps>) {
  const isBar = useScrolledPast(BAR_AFTER_PX);
  const navRef = useRef<HTMLElement>(null);
  const homeRef = useRef<HTMLAnchorElement>(null);

  useLayoutEffect(() => {
    const leavingPart = isBar ? TOP_PART : PHONE_BAR_PART;
    const focused = document.activeElement;

    if (
      navRef.current?.contains(focused) === true &&
      focused?.closest(`[data-header-part=${leavingPart}]`) &&
      (isBar || isPhoneHeader())
    ) {
      homeRef.current?.focus({ preventScroll: true });
    }
  }, [isBar]);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40 noscript:absolute">
      <nav
        aria-label="Primary"
        className={cn(
          "group/header pointer-events-auto relative mx-auto flex h-16 w-full items-center pl-5",
          "[--fade-delay:300ms] [--move-delay:0ms]",
          "data-bar:[--fade-delay:0ms] data-bar:[--move-delay:150ms]",
          "transition-[width,height,padding,translate] delay-(--move-delay) duration-300 ease-travel",
          "lg:h-18 lg:w-[calc(100%-80px)] lg:pl-0 xl:w-300",
          "data-bar:h-14 data-bar:w-[min(350px,100%-20px)] data-bar:translate-y-3 data-bar:pl-5",
          "max-[22.5rem]:data-bar:pl-3.5 sm:data-bar:w-104.5 sm:data-bar:translate-y-4",
        )}
        data-bar={isBar ? "" : undefined}
        ref={navRef}
      >
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-x-0 top-0 h-18 landing-sky-veil lg:hidden",
            "transition-opacity delay-(--move-delay) duration-150 ease-quick",
            "group-data-bar/header:opacity-0",
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-0 rounded-landing-panel landing-glass opacity-0 shadow-landing-bar",
            "transition-opacity delay-(--move-delay) duration-300 ease-quick",
            "group-data-bar/header:opacity-100",
          )}
        />

        <Link
          aria-label="Huglead home"
          className={cn("relative shrink-0 rounded-chip", linkFocusClassName)}
          href={routes.home}
          ref={homeRef}
        >
          <Wordmark className="h-8 text-fg" />
        </Link>

        <ul
          className={cn(topPartClassName, "absolute left-40 flex gap-8 max-lg:hidden")}
          data-header-part={TOP_PART}
        >
          {SITE_PRIMARY_LINKS.map((link) => (
            <SiteNavLinkItem
              className={textLinkClassName}
              currentPath={undefined}
              key={link.href}
              link={link}
            />
          ))}
        </ul>

        <div className="ml-auto flex items-center lg:relative">
          <div
            className={cn(
              topPartClassName,
              "absolute flex max-lg:right-14.5 lg:right-full lg:mr-6",
            )}
            data-header-part={TOP_PART}
          >
            {stars}
          </div>

          <div
            className={cn(
              phoneBarPartClassName,
              "relative flex items-center gap-4.5 max-[22.5rem]:gap-3 sm:gap-6",
            )}
            data-header-part={PHONE_BAR_PART}
          >
            <Link className={textLinkClassName} href={routes.login}>
              {LANDING_COPY.loginLabel}
            </Link>
            <Button
              className={cn(
                "max-lg:[transition:all_0s_linear_var(--fade-delay)] max-[22.5rem]:px-3.5",
                "lg:[transition:background-color_150ms_var(--ease-quick),height_300ms_var(--ease-travel)_var(--move-delay),padding_300ms_var(--ease-travel)_var(--move-delay),border-radius_300ms_var(--ease-travel)_var(--move-delay),font-size_300ms_var(--ease-travel)_var(--move-delay),box-shadow_300ms_var(--ease-travel)_var(--move-delay)]",
              )}
              href={routes.signup}
              size={isBar ? "marketing-bar" : "marketing-sm"}
              variant={isBar ? "marketing-bar" : "marketing-flat"}
              {...analyticsCtaAttributes({ cta: "sign_up", location: "landing_header" })}
            >
              {LANDING_COPY.signupLabel}
            </Button>
          </div>
        </div>

        <div
          className={cn(topPartClassName, "absolute right-2.5 lg:hidden")}
          data-header-part={TOP_PART}
        >
          <LandingHeaderMenu closed={isBar} />
        </div>
      </nav>
    </header>
  );
}
