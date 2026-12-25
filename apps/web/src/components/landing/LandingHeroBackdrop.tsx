import { HERO_PHOTO } from "./landing-photos";
import { LandingPhoto } from "./LandingPhoto";

/** The mountain photo between a sky and a fog that ends in the next section's color. */
export function LandingHeroBackdrop() {
  return (
    <div className="absolute inset-0 overflow-clip bg-linear-to-b from-landing-sky-top to-landing-sky to-40%">
      <div className="absolute top-52.5 left-1/2 h-191 w-160 -translate-x-1/2 mask-[linear-gradient(transparent,black_170px)] sm:top-15 sm:h-240 sm:w-[max(1440px,100%)] sm:mask-[linear-gradient(transparent,black_220px)]">
        <LandingPhoto alt="" photo={HERO_PHOTO} priority />
      </div>
      <div className="absolute top-117.5 left-1/2 h-60 w-full -translate-x-1/2 bg-linear-to-b from-transparent via-landing-peach/55 via-52% to-transparent mask-[linear-gradient(90deg,transparent,black_85%)] mix-blend-multiply sm:top-100 sm:h-82.5 sm:w-[max(1440px,100%)] sm:mask-[linear-gradient(90deg,transparent_12%,black_78%)]" />
      <div className="absolute inset-x-0 top-[calc(100%-210px)] h-60 bg-linear-to-b from-transparent via-landing-fog/55 via-[112px] to-landing-fog to-[201px] motion-safe:animate-landing-fog sm:top-[calc(100%-200px)] sm:via-[109px] sm:to-[196px]" />
    </div>
  );
}
