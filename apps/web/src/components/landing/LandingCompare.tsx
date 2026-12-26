import { cn, Link, LinkedInLogo, Text } from "@huglead/ui";
import {
  LANDING_COMPARE,
  LANDING_COMPARE_PERSON,
  LANDING_REPLY_RATE,
  LANDING_WHY_NOW_LABEL,
} from "../../content/marketing-copy";
import { LandingField } from "./LandingField";
import { LandingHeadline } from "./LandingHeadline";
import { LandingLeadHeader } from "./LandingLeadHeader";

const HEADING_ID = "compare-heading";

const cardClassName = cn(
  "flex flex-col rounded-landing-panel p-5 landing-tile:rounded-landing-tile landing-tile:p-8",
);
const pairClassName = cn("grid landing-tile:grid-cols-2 landing-tile:gap-6");
const sourceLinkClassName = cn(
  "rounded-sm underline decoration-accent/40 hover:decoration-accent",
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-landing-focus",
);

function ListCard() {
  const { email, firm, listLabel, name, role } = LANDING_COMPARE_PERSON;

  return (
    <div className={cn(cardClassName, "border border-landing-line bg-landing-mist")}>
      <Text className="text-sm/5 text-landing-fg-muted">{listLabel}</Text>
      <div className="mt-2 flex grow flex-col">
        {[name, role, firm, email].map((line) => (
          <Text
            className={cn(
              "flex min-h-13 grow items-center border-landing-line text-base/6",
              "text-landing-fg-row not-last:border-b max-[22.5rem]:text-sm/6",
            )}
            key={line}
          >
            {line}
          </Text>
        ))}
      </div>
    </div>
  );
}

function LeadCard() {
  const { leadLabel, name, portrait, post, role, whyNow } = LANDING_COMPARE_PERSON;

  return (
    <div className={cn(cardClassName, "bg-bg shadow-landing-lead")}>
      <Text className="text-sm/5 text-landing-fg-muted">{leadLabel}</Text>
      <LandingLeadHeader className="mt-4" detail={role} name={name} portrait={portrait} />
      <div className="mt-4.5 flex gap-2.5 landing-tile:gap-3">
        <LinkedInLogo className="mt-1 size-5 shrink-0 landing-tile:mt-1.5" />
        <Text className="text-xl/6.75 tracking-landing-quote text-pretty landing-tile:text-2xl/8.25">
          {post}
        </Text>
      </div>
      <LandingField
        className="mt-5 border-t border-landing-line pt-4.5"
        label={LANDING_WHY_NOW_LABEL}
      >
        <Text className="mt-0.5 text-base/6 text-pretty">{whyNow}</Text>
      </LandingField>
    </div>
  );
}

export function LandingCompare() {
  const { after, before, claim, claimUrl } = LANDING_COMPARE.detail;

  return (
    <section
      aria-labelledby={HEADING_ID}
      className={cn(
        "bg-linear-to-b from-landing-fog from-55% to-landing-mist px-5 py-18 sm:px-6",
        "landing-tile:py-24",
      )}
      id="compare"
    >
      <div className="mx-auto max-w-249">
        <LandingHeadline
          first={LANDING_COMPARE.first}
          id={HEADING_ID}
          second={LANDING_COMPARE.second}
          size="section"
        />
        <Text
          className={cn(
            "mt-4 max-w-155 text-lead/6.25 tracking-landing-copy text-pretty text-landing-fg-muted",
            "sm:mt-5 sm:text-lg/6.75",
          )}
        >
          {before}
          <Link className={sourceLinkClassName} href={claimUrl} rel="noopener" target="_blank">
            {claim}
          </Link>
          {after}
        </Text>

        <div
          aria-label={LANDING_COMPARE.pictureLabel}
          className="mt-9 landing-tile:mt-12"
          role="img"
        >
          <div aria-hidden="true" className={cn(pairClassName, "gap-4")}>
            <ListCard />
            <LeadCard />
          </div>
        </div>

        <div
          className={cn(pairClassName, "mt-12 gap-4 landing-tile:mt-16 landing-tile:items-center")}
        >
          <Text
            as="span"
            className={cn(
              "font-landing-light text-landing-price font-light tracking-landing-score",
            )}
          >
            {LANDING_REPLY_RATE.rate}
          </Text>
          <div className="flex flex-col gap-3">
            <Text className="text-xl/7 tracking-landing-quote text-pretty">
              {LANDING_REPLY_RATE.sentence}
            </Text>
            <Text className="text-card/5.75 tracking-landing-ui text-landing-fg-muted">
              {LANDING_REPLY_RATE.quote}
              <br />
              <Link
                className={sourceLinkClassName}
                href={LANDING_REPLY_RATE.sourceUrl}
                rel="noopener"
                target="_blank"
              >
                {LANDING_REPLY_RATE.source}
              </Link>
            </Text>
            <Text className="text-card/5.75 tracking-landing-ui text-landing-fg-muted">
              {LANDING_REPLY_RATE.closing}
            </Text>
          </div>
        </div>
      </div>
    </section>
  );
}
