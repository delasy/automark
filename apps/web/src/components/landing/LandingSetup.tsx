import { routes } from "@huglead/shared/constants";
import { Button, cn, Heading, Text } from "@huglead/ui";
import type { ReactNode } from "react";
import { LANDING_COPY, LANDING_SETUP, LANDING_SETUP_STEPS } from "../../content/marketing-copy";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { SETUP_PHOTO } from "./landing-photos";
import { LandingHeadline } from "./LandingHeadline";
import { LandingPhoto } from "./LandingPhoto";
import { LandingReveal } from "./LandingReveal";
import { LandingAnswerPanel, LandingPromptPanel, LandingSearchPanel } from "./LandingSetupPanels";

interface SetupStep {
  copy: keyof typeof LANDING_SETUP_STEPS;
  panel: ReactNode;
  /** Where this step's window on the ridges starts, so the hills run on from picture to picture. */
  photoClassName: string;
}

interface StepPictureProps {
  children: ReactNode;
  label: string;
  photoClassName: string;
}

const HEADING_ID = "how-it-works-heading";

const STEPS: readonly SetupStep[] = [
  { copy: "prompt", panel: <LandingPromptPanel />, photoClassName: cn("left-0") },
  { copy: "search", panel: <LandingSearchPanel />, photoClassName: cn("-left-102") },
  {
    copy: "answer",
    panel: <LandingAnswerPanel />,
    photoClassName: cn("left-[max(-51rem,100%-75rem)]"),
  },
];

function StepPicture({ children, label, photoClassName }: Readonly<StepPictureProps>) {
  return (
    <div
      aria-label={label}
      className={cn(
        "relative isolate h-88 overflow-clip rounded-landing-panel bg-landing-photo-setup",
        "max-[24rem]:text-pretty md:h-105 md:w-96 md:shrink-0 md:rounded-landing-tile xl:w-full",
      )}
      role="img"
    >
      <div aria-hidden="true" className="contents">
        <div
          className={cn(
            "absolute -top-16.5 h-105 w-300 md:top-0",
            "reveal-waiting:[transform:translateX(5%)_scale(1.1)] reveal-shown:animate-landing-glide",
            photoClassName,
          )}
        >
          <LandingPhoto alt="" photo={SETUP_PHOTO} />
        </div>
        <div className="relative m-5 max-[24rem]:m-4 md:m-7">{children}</div>
      </div>
    </div>
  );
}

/** Three steps: a row from 1280px, a step per row from 768px, stacked on phones. */
export function LandingSetup() {
  return (
    <section
      aria-labelledby={HEADING_ID}
      className={cn(
        "overflow-x-clip bg-linear-to-b from-landing-mist from-70% to-landing-dawn px-5 py-18",
        "sm:px-6 landing-tile:py-24 xl:px-10 xl:py-28",
      )}
      id="how-it-works"
    >
      <div className="mx-auto flex max-w-300 flex-col items-center">
        <LandingHeadline
          className="text-center"
          first={LANDING_SETUP.first}
          id={HEADING_ID}
          second={LANDING_SETUP.second}
          size="section"
        />
        <Button
          className="mt-6 w-full sm:mt-7 sm:w-auto"
          href={routes.signup}
          size="marketing"
          variant="marketing"
          {...analyticsCtaAttributes({ cta: "sign_up", location: "landing_setup" })}
        >
          {LANDING_COPY.signupLabel}
        </Button>

        <ol
          className={cn(
            "mt-10 grid w-full max-w-110 grid-cols-1 gap-10 md:mt-14 md:max-w-172.5 md:gap-8",
            "xl:max-w-none xl:grid-cols-3 xl:gap-6",
          )}
        >
          {STEPS.map(({ copy, panel, photoClassName }, index) => {
            const { detail, pictureLabel, title } = LANDING_SETUP_STEPS[copy];

            return (
              <li key={copy}>
                <LandingReveal
                  className={cn(
                    "flex flex-col gap-5 md:flex-row md:items-center md:gap-8",
                    "xl:flex-col xl:items-stretch xl:gap-6",
                  )}
                >
                  <StepPicture label={pictureLabel} photoClassName={photoClassName}>
                    {panel}
                  </StepPicture>
                  <div className="flex gap-4.5 pr-3 pl-1 md:max-xl:px-0">
                    <Text
                      aria-hidden="true"
                      as="span"
                      className={cn(
                        "w-6.5 shrink-0 font-landing-light text-heading-44/10.5 font-light",
                        "tracking-tighter text-landing-headline-soft",
                      )}
                    >
                      {index + 1}
                    </Text>
                    <div className="flex flex-col gap-1.5">
                      <Heading className="text-heading-19/6.5 font-medium text-balance" level={3}>
                        {title}
                      </Heading>
                      <Text
                        className={cn(
                          "text-card/5.75 tracking-landing-ui text-pretty text-landing-fg-muted",
                        )}
                      >
                        {detail}
                      </Text>
                    </div>
                  </div>
                </LandingReveal>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
