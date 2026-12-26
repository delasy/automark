import { cn, LinkedInLogo, Text } from "@huglead/ui";
import { LANDING_EXAMPLE, LANDING_WHY_NOW_LABEL } from "../../content/marketing-copy";
import { LandingField } from "./LandingField";
import { LandingLeadHeader } from "./LandingLeadHeader";
import { LandingWindow } from "./LandingWindow";

const arriveClassName = cn(
  "[--landing-arrive-y:0.375rem] motion-safe:animate-landing-arrive",
  "motion-safe:[animation-duration:400ms]",
);

function HeroPost() {
  return (
    <>
      <Text className="flex items-center gap-2 text-sm/5 text-landing-fg-muted">
        <LinkedInLogo className="size-3.75 shrink-0" />
        {LANDING_EXAMPLE.source}
      </Text>
      <LandingLeadHeader
        className="mt-3 landing-tile:mt-4.5"
        detail={LANDING_EXAMPLE.role}
        name={LANDING_EXAMPLE.person}
        portrait={LANDING_EXAMPLE.portrait}
      />
      <Text
        className={cn(
          "mt-3 text-xl/6.75 tracking-landing-quote",
          "landing-tile:mt-4.5 landing-tile:text-2xl/8.25",
        )}
      >
        {LANDING_EXAMPLE.post}{" "}
        <span className="landing-mark motion-safe:animate-landing-mark">
          {LANDING_EXAMPLE.question}
        </span>
      </Text>
    </>
  );
}

function HeroAnswer() {
  return (
    <div className="flex flex-col gap-3.5">
      <Text className="text-sm/5 text-landing-fg-muted">{LANDING_EXAMPLE.assistantLabel}</Text>
      <Text
        className={cn(
          "self-end rounded-landing-tile rounded-br-landing-tail bg-landing-tint px-4 py-2.25",
          "text-base/5.75",
        )}
      >
        {LANDING_EXAMPLE.prompt}
      </Text>
      <Text
        className={cn(
          "text-base/6 text-pretty",
          arriveClassName,
          "motion-safe:[animation-delay:700ms]",
        )}
      >
        {LANDING_EXAMPLE.answer}
      </Text>
      <LandingField
        className={cn(arriveClassName, "motion-safe:[animation-delay:850ms]")}
        label={LANDING_WHY_NOW_LABEL}
      >
        <Text className="text-base/6 text-pretty">{LANDING_EXAMPLE.whyNow}</Text>
      </LandingField>
      <LandingField
        className={cn(arriveClassName, "motion-safe:[animation-delay:1000ms]")}
        label={LANDING_EXAMPLE.messageLabel}
      >
        <Text
          className={cn(
            "mt-1.5 rounded-landing-control border border-landing-line px-4 py-3 text-base/6 text-pretty",
          )}
        >
          {LANDING_EXAMPLE.message}
        </Text>
      </LandingField>
    </div>
  );
}

export function LandingHeroLead({ className }: Readonly<{ className?: string }>) {
  return (
    <LandingWindow
      className={className}
      label={LANDING_EXAMPLE.pictureLabel}
      left={<HeroPost />}
      right={<HeroAnswer />}
    />
  );
}
