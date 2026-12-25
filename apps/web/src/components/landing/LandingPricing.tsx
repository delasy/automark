import { CheckIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { Button, cn, Heading, Link, Text } from "@huglead/ui";
import {
  LANDING_COPY,
  LANDING_PRICING,
  LANDING_PRICING_INCLUDED,
  PRICING_REFUND,
  PRICING_TERMS,
} from "../../content/marketing-copy";
import { PLAN_PER_INTERVAL, PLAN_PRICE } from "../../content/plan-price";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { PRICING_PHOTO } from "./landing-photos";
import { LandingHeadline } from "./LandingHeadline";
import { LandingPhoto } from "./LandingPhoto";
import { LandingReveal } from "./LandingReveal";
import { WarmEdge } from "./WarmEdge";

const HEADING_ID = "price-heading";

/** The ticks draw one after another once the panel has risen. */
const tickDelayClassNames = [
  cn("reveal-shown:[animation-delay:300ms]"),
  cn("reveal-shown:[animation-delay:420ms]"),
  cn("reveal-shown:[animation-delay:540ms]"),
  cn("reveal-shown:[animation-delay:660ms]"),
];

/** The price over the ridges. They fade into the panel's white, so the photo has no top edge. */
function PriceHalf() {
  return (
    <div
      className={cn(
        "relative isolate flex h-99 flex-col overflow-clip rounded-t-landing-panel px-6 pt-8",
        "max-[22.5rem]:px-5 sm:h-120 sm:rounded-t-landing-tile sm:px-12 sm:pt-12",
        "landing-panel:w-1/2 landing-panel:rounded-tr-none landing-panel:rounded-bl-landing-tile",
      )}
    >
      <div
        className={cn(
          "absolute top-10 left-1/2 -z-1 h-89 w-124.5 -translate-x-1/2 sm:top-17.5 sm:h-102.5",
          "mask-[linear-gradient(transparent,black_220px)]",
        )}
      >
        <LandingPhoto alt="" photo={PRICING_PHOTO} />
      </div>

      <Text className="flex items-end gap-3.5">
        <span className="font-landing-light text-landing-price font-light tracking-landing-score">
          {PLAN_PRICE}
        </span>{" "}
        <span
          className={cn(
            "pb-2.75 text-lg/6.75 tracking-landing-copy whitespace-nowrap text-landing-fg-muted",
            "sm:pb-3.25",
          )}
        >
          {PLAN_PER_INTERVAL}
        </span>
      </Text>

      <Button
        className="mt-6 sm:mt-8 sm:self-start"
        href={routes.signup}
        size="marketing"
        variant="marketing"
        {...analyticsCtaAttributes({ cta: "sign_up", location: "landing_pricing" })}
      >
        {LANDING_COPY.signupLabel}
      </Button>

      <Text
        className={cn(
          "mt-5 text-card/5.75 tracking-landing-ui text-landing-fg-sky",
          "max-[24rem]:text-pretty",
        )}
      >
        {PRICING_TERMS}
        <br />
        <Link
          className={cn(
            "rounded-sm text-inherit focus-visible:outline-3 focus-visible:outline-offset-2",
            "focus-visible:outline-landing-focus",
          )}
          href={routes.refunds}
        >
          {PRICING_REFUND}
        </Link>
      </Text>
    </div>
  );
}

function IncludedHalf() {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 px-6 pt-7 pb-3 max-[22.5rem]:px-5",
        "sm:gap-5 sm:px-12 sm:pt-13.5 sm:pb-9 landing-panel:w-1/2",
      )}
    >
      <Heading className="text-2xl/7.5 font-normal tracking-title sm:text-heading-28/8.5" level={3}>
        {LANDING_PRICING.includedLabel}
      </Heading>
      <ul>
        {LANDING_PRICING_INCLUDED.map((line, index) => (
          <li
            className={cn(
              "flex min-h-18 items-center gap-3.5 border-landing-line-list not-last:border-b",
              "sm:min-h-20.5",
            )}
            key={line}
          >
            <CheckIcon
              aria-hidden="true"
              className={cn(
                "size-5 shrink-0 text-accent [stroke-dasharray:25]",
                "reveal-waiting:[stroke-dashoffset:25] reveal-shown:animate-landing-tick",
                tickDelayClassNames[index],
              )}
              strokeWidth={1.8}
            />
            <Text
              as="span"
              className="text-base/5.75 tracking-landing-copy text-landing-fg-sky sm:text-lead/6.25"
            >
              {line}
            </Text>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One panel: the price left and what it includes right from 1080px, stacked below that. */
export function LandingPricing() {
  return (
    <section
      aria-labelledby={HEADING_ID}
      className={cn(
        "bg-linear-to-b from-landing-dawn from-60% to-landing-dusk-high px-5 pt-18 pb-20",
        "sm:px-6 landing-tile:py-24 xl:pt-28 xl:pb-32",
      )}
      id="price"
    >
      <LandingHeadline
        className="text-center"
        first={LANDING_PRICING.first}
        id={HEADING_ID}
        second={LANDING_PRICING.second}
        size="section"
      />

      <LandingReveal className="mt-8 sm:mt-10 landing-panel:mt-14">
        <div
          className={cn(
            "relative mx-auto max-w-124.5 rounded-landing-panel bg-bg shadow-landing-price",
            "sm:rounded-landing-tile landing-panel:flex landing-panel:max-w-249",
            "reveal-waiting:translate-y-4 reveal-waiting:opacity-60",
            "reveal-shown:transition-[opacity,translate] reveal-shown:duration-600",
            "reveal-shown:ease-arrival",
          )}
        >
          <PriceHalf />
          <IncludedHalf />
          <WarmEdge
            className={cn("inset-x-5 sm:inset-x-6", "reveal-shown:[animation-delay:200ms]")}
          />
        </div>
      </LandingReveal>
    </section>
  );
}
