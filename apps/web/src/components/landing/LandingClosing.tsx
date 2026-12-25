import { routes } from "@huglead/shared/constants";
import { Button, cn, Heading, Text } from "@huglead/ui";
import { LANDING_CLOSING, LANDING_COPY } from "../../content/marketing-copy";
import { analyticsCtaAttributes } from "../../lib/analytics-cta";
import { ConnectMenu } from "./ConnectMenu";
import { CABIN_PHOTO } from "./landing-photos";
import { LandingCabin } from "./LandingCabin";
import { LandingPhoto } from "./LandingPhoto";

const HEADING_ID = "closing-heading";

/**
 * The night around the cabin. The cabin stands at 67.66% of the photo: centered up to 1440px, and
 * from there on the photo's right edge stays at the screen's. Phones get only the part they show.
 */
function ClosingBackdrop() {
  return (
    <div className="absolute inset-0 -z-1 overflow-clip">
      <LandingCabin
        className={cn(
          "absolute aspect-4000/2051 w-(--cabin-width)",
          "[--cabin-width:max(100vw,clamp(1180px,1180px+(100vw-390px)*0.998,2228px))]",
          "right-[min(0px,50%-0.3234*var(--cabin-width))]",
          "bottom-[clamp(-62px,-37px-(100vw-390px)*0.0238,-37px)]",
          "mask-[linear-gradient(transparent,black_clamp(130px,130px+(100vw-390px)*0.0667,200px))]",
        )}
      >
        <LandingPhoto
          alt={LANDING_CLOSING.photoAlt}
          className="max-sm:left-[40.5085%] max-sm:w-[54.2373%]"
          photo={CABIN_PHOTO}
        />
      </LandingCabin>
      <div
        className={cn(
          "absolute inset-x-0 top-0 h-[clamp(480px,480px+(100vw-390px)*0.1334,620px)]",
          "bg-linear-to-b from-landing-night-blue/50 via-landing-night-blue/34 via-45%",
          "to-transparent",
        )}
      />
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 h-[clamp(90px,90px+(100vw-390px)*0.0477,140px)]",
          "bg-linear-to-b from-transparent to-landing-ground",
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
        "min-h-[clamp(768px,768px+(100vw-390px)*0.2591,1040px)]",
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
        {LANDING_CLOSING.detail}
      </Text>

      <div className="mt-6 flex w-full flex-col gap-3 sm:mt-7 sm:w-auto sm:flex-row">
        <Button
          href={routes.signup}
          size="marketing"
          variant="marketing-night"
          {...analyticsCtaAttributes({ cta: "sign_up", location: "landing_closing" })}
        >
          {LANDING_COPY.signupLabel}
        </Button>
        <ConnectMenu surface="night" />
      </div>
    </section>
  );
}
