import { cn, Heading, Text } from "@huglead/ui";
import {
  LANDING_CLOSING,
  LANDING_COPY,
  LANDING_FREE_LEADS_NOTE,
} from "../../content/marketing-copy";
import { ConnectMenu } from "./ConnectMenu";
import { HOUSE_PHOTO } from "./landing-photos";
import { LandingPhoto } from "./LandingPhoto";
import { LandingReveal } from "./LandingReveal";
import { LandingSignupButton } from "./LandingSignupButton";

const HEADING_ID = "closing-heading";

function ClosingBackdrop() {
  return (
    <div className="absolute inset-0 -z-1 overflow-clip">
      <div
        className={cn(
          "absolute inset-x-0 h-[calc(var(--house-width)*993/1960)]",
          "bottom-[calc(var(--house-width)*-0.06)]",
          "mask-[linear-gradient(transparent,black_clamp(130px,130px+(100vw-390px)*0.0667,200px))]",
        )}
      >
        <div
          className={cn(
            "absolute inset-y-0 left-1/2 w-(--house-width) -translate-x-1/2",
            "max-sm:-translate-x-[53.261%]",
          )}
        >
          <LandingPhoto
            alt={LANDING_CLOSING.photoAlt}
            className="max-sm:left-[27.174%] max-sm:w-[52.174%]"
            photo={HOUSE_PHOTO}
          />
        </div>
        <LandingReveal className="absolute inset-x-0 top-1/2 h-2/5">
          <div
            className={cn(
              "absolute inset-x-0 -top-5/4 h-5/2 bg-landing-night opacity-0",
              "reveal-waiting:opacity-75 reveal-shown:transition-opacity",
              "reveal-shown:duration-900 reveal-shown:ease-quick",
            )}
          />
        </LandingReveal>
      </div>
      <div
        className={cn(
          "absolute inset-x-0 top-0 h-[clamp(480px,480px+(100vw-390px)*0.1334,620px)]",
          "bg-linear-to-b from-landing-night-blue/50 via-landing-night-blue/34 via-45%",
          "to-transparent",
        )}
      />
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 h-[calc(var(--house-width)*0.09)]",
          "bg-[linear-gradient(transparent,rgb(0_0_0/0.3)_35%,rgb(0_0_0/0.78)_72%,black)]",
        )}
      />
    </div>
  );
}

export function LandingClosing() {
  return (
    <section
      aria-labelledby={HEADING_ID}
      className={cn(
        "relative isolate z-1 flex flex-col items-center bg-landing-night px-5 text-center sm:px-6",
        "pb-[calc(var(--house-width)*0.3)] [--house-width:max(100vw,770px+(100vw-390px)*0.638)]",
        "max-sm:[--house-width:max(192vw,770px+(100vw-390px)*0.638)]",
        "pt-[clamp(72px,72px+(100vw-390px)*0.0229,96px)]",
      )}
      id="get-started"
    >
      <ClosingBackdrop />

      <Heading
        className="font-landing-light text-landing-closing font-light tracking-landing-closing text-white"
        id={HEADING_ID}
        level={2}
      >
        <span className="block">{LANDING_CLOSING.first}</span>{" "}
        <span className="block">{LANDING_CLOSING.second}</span>
      </Heading>
      <Text
        className={cn(
          "mt-4 text-lead/6.25 tracking-landing-copy text-balance text-landing-fg-night",
          "sm:mt-5 sm:text-lg/6.75",
        )}
      >
        {LANDING_FREE_LEADS_NOTE}
      </Text>

      <div className="mt-6 flex w-full flex-col gap-3 sm:mt-7 sm:w-auto sm:flex-row">
        <LandingSignupButton
          label={LANDING_COPY.findLeadsLabel}
          location="landing_closing"
          variant="marketing-night"
        />
        <ConnectMenu surface="night" />
      </div>
    </section>
  );
}
