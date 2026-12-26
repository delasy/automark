"use client";

import { routes } from "@huglead/shared/constants";
import { Button, cn, Link, Wordmark } from "@huglead/ui";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { LANDING_COPY } from "../../content/marketing-copy";
import { useScrolledPast } from "../../hooks/useScrolledPast";
import { analyticsCtaAttributes, type AnalyticsCtaAttributes } from "../../lib/analytics-cta";
import { SITE_PRIMARY_LINKS } from "../layouts/site-nav.constant";
import { SiteNavLinkItem } from "../layouts/SiteNavLinkItem";
import { VisitorSwitch } from "../layouts/VisitorSwitch";
import { LandingHeaderGlass } from "./LandingHeaderGlass";
import { LandingHeaderMenu } from "./LandingHeaderMenu";

interface LandingHeaderProps {
  stars: ReactNode;
}

const BAR_AFTER_PX = 80;
const PHONE_HEADER_QUERY = "(width < 64rem)";

const TOP_PART = "top";
const BAR_PART = "bar";
const PHONE_BAR_PART = "phone-bar";

const linkFocusClassName = cn(
  "focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-landing-focus",
);

const textLinkClassName = cn(
  "rounded-sm text-row/5.25 font-medium text-fg transition-colors duration-150 ease-quick",
  "hover:text-accent hover:no-underline",
  linkFocusClassName,
);

const travelClassName = cn("delay-(--move-delay) duration-300 ease-travel");

const topPartClassName = cn(
  "[transition:opacity_150ms_var(--ease-quick)_var(--fade-delay),visibility_150ms_linear_var(--fade-delay)]",
  "group-data-bar/header:invisible group-data-bar/header:opacity-0",
);

const barFadeClassName = cn(
  "[transition:opacity_300ms_var(--ease-quick)_var(--move-delay),visibility_300ms_linear_var(--move-delay)]",
);

const phoneBarPartClassName = cn(
  barFadeClassName,
  "max-lg:invisible max-lg:opacity-0",
  "max-lg:group-data-bar/header:visible max-lg:group-data-bar/header:opacity-100",
);

function isPhoneHeader(): boolean {
  return window.matchMedia(PHONE_HEADER_QUERY).matches;
}

export function LandingHeader({ stars }: Readonly<LandingHeaderProps>) {
  const isBar = useScrolledPast(BAR_AFTER_PX);
  const navRef = useRef<HTMLElement>(null);
  const homeRef = useRef<HTMLAnchorElement>(null);

  useLayoutEffect(() => {
    const focused = document.activeElement;
    const part = focused?.closest<HTMLElement>("[data-header-part]")?.dataset.headerPart;
    const isLeaving = isBar
      ? part === TOP_PART
      : part === BAR_PART || (part === PHONE_BAR_PART && isPhoneHeader());

    if (navRef.current?.contains(focused) === true && isLeaving) {
      homeRef.current?.focus({ preventScroll: true });
    }
  }, [isBar]);

  return (
    <header className="@container pointer-events-none fixed inset-x-0 top-0 z-40 noscript:absolute">
      <nav
        aria-label="Primary"
        className={cn(
          "group/header pointer-events-auto mx-auto flex items-center",
          "mt-3 h-14 w-[min(370px,100%-20px)] pl-5 max-[22.5rem]:pl-3.5 sm:mt-4 sm:w-104.5",
          "[--bar-side:max(10px,50cqw-185px)] sm:[--bar-side:calc(50cqw_-_--spacing(52.25))]",
          "[--top-side:0px] lg:[--top-side:--spacing(10)]",
          "xl:[--top-side:calc(50cqw_-_--spacing(150))]",
          "[--slide:calc(var(--bar-side)-var(--top-side))]",
          "[--rise:--spacing(2)] sm:[--rise:--spacing(3)] lg:[--rise:--spacing(2)]",
          "[--fade-delay:300ms] [--move-delay:0ms]",
          "data-bar:[--fade-delay:0ms] data-bar:[--move-delay:150ms]",
        )}
        data-bar={isBar ? "" : undefined}
        ref={navRef}
      >
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 h-18 landing-sky-veil lg:hidden",
            "transition-opacity delay-(--move-delay) duration-150 ease-quick",
            "group-data-bar/header:opacity-0",
          )}
        />
        <LandingHeaderGlass />

        <Link
          aria-label="Huglead home"
          className={cn(
            travelClassName,
            "relative shrink-0 rounded-chip transition-[translate]",
            "-translate-x-(--slide) -translate-y-(--rise)",
            "max-[22.5rem]:-translate-x-[calc(var(--slide)_-_--spacing(1.5))]",
            "lg:-translate-x-[calc(var(--slide)_+_--spacing(5))]",
            "group-data-bar/header:translate-none",
            linkFocusClassName,
          )}
          href={routes.home}
          ref={homeRef}
        >
          <Wordmark
            className={cn(
              travelClassName,
              "h-8 text-fg transition-[height] group-data-bar/header:h-6",
            )}
          />
        </Link>

        <ul
          className={cn(
            topPartClassName,
            "absolute top-0 left-[calc(var(--top-side)_+_--spacing(40))] flex h-18 items-center gap-8",
            "max-lg:hidden",
          )}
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

        <Link
          className={cn(
            textLinkClassName,
            barFadeClassName,
            "invisible relative mr-3.5 ml-auto opacity-0 sm:mr-6",
            "group-data-bar/header:visible group-data-bar/header:opacity-100",
          )}
          data-header-part={BAR_PART}
          href={routes.pricing}
        >
          {LANDING_COPY.pricingLabel}
        </Link>

        <div className="flex items-center lg:relative">
          <div
            className={cn(
              topPartClassName,
              "absolute top-3 right-14.5 lg:top-2.5 lg:right-full lg:mr-6",
              "lg:translate-x-[calc(var(--slide)_+_--spacing(6.25))] lg:-translate-y-(--rise)",
            )}
            data-header-part={TOP_PART}
          >
            {stars}
          </div>

          <div
            className={cn(
              phoneBarPartClassName,
              "flex items-center gap-3.5 max-[24rem]:gap-0 sm:gap-6",
            )}
            data-header-part={PHONE_BAR_PART}
          >
            <span
              className={cn(
                travelClassName,
                "relative flex transition-[translate] max-[24rem]:hidden",
                "translate-x-(--slide) -translate-y-(--rise)",
                "lg:translate-x-[calc(var(--slide)_+_--spacing(6.25))]",
                "group-data-bar/header:translate-none",
              )}
            >
              <VisitorSwitch
                signedIn={null}
                signedOut={
                  <Link className={textLinkClassName} href={routes.login}>
                    {LANDING_COPY.loginLabel}
                  </Link>
                }
              />
            </span>
            <VisitorSwitch
              signedIn={<LandingHeaderButton href={routes.account} label="Account" />}
              signedOut={
                <LandingHeaderButton
                  ctaAttributes={analyticsCtaAttributes({
                    cta: "sign_up",
                    location: "landing_header",
                  })}
                  href={routes.signup}
                  label={LANDING_COPY.signupLabel}
                />
              }
            />
          </div>
        </div>

        <div
          className={cn(topPartClassName, "absolute top-2.5 right-2.5 lg:hidden")}
          data-header-part={TOP_PART}
        >
          <LandingHeaderMenu closed={isBar} />
        </div>
      </nav>
    </header>
  );
}

interface LandingHeaderButtonProps {
  ctaAttributes?: AnalyticsCtaAttributes;
  href: string;
  label: string;
}

function LandingHeaderButton({ ctaAttributes, href, label }: Readonly<LandingHeaderButtonProps>) {
  return (
    <span
      className={cn(
        travelClassName,
        "relative flex h-14 items-center rounded-r-landing-panel transition-[translate]",
        "pr-2.25 pl-2 max-[22.5rem]:pr-0.75 max-[22.5rem]:pl-0.5 sm:pr-3.25 sm:pl-3",
        "translate-x-(--slide) -translate-y-(--rise)",
        "lg:translate-x-[calc(var(--slide)_+_--spacing(3.25))]",
        "group-data-bar/header:translate-none",
        "group-data-bar/header:has-focus-visible:outline-3",
        "group-data-bar/header:has-focus-visible:outline-landing-focus",
      )}
    >
      <Button
        className="static isolate group-data-bar/header:focus-visible:outline-none"
        href={href}
        size="marketing-sm"
        variant="marketing-flat"
        {...ctaAttributes}
      >
        <span
          aria-hidden="true"
          className={cn(
            travelClassName,
            "absolute inset-0 -z-1 rounded-r-landing-panel bg-inherit shadow-landing-cta-bar",
            "transition-[clip-path]",
            "lg:[clip-path:inset(--spacing(2.75)_--spacing(3.5)_--spacing(2.75)_--spacing(3.25)_round_var(--radius-landing-button-sm))]",
            "lg:group-data-bar/header:[clip-path:inset(-1px_round_0_var(--radius-landing-panel)_var(--radius-landing-panel)_0)]",
          )}
        />
        <span
          className={cn(
            travelClassName,
            "transition-[scale] [text-box:trim-both_cap_alphabetic]",
            "group-data-bar/header:scale-[calc(15/14)] max-lg:scale-[calc(15/14)]",
          )}
        >
          {label}
        </span>
      </Button>
    </span>
  );
}
