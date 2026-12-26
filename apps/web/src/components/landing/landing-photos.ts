import type { StaticImageData } from "next/image";
import type { LandingPortrait } from "../../content/marketing-copy";
import heroDesktop1440 from "./photos/hero-desktop-1440.avif";
import heroDesktop1920 from "./photos/hero-desktop-1920.avif";
import heroDesktop2560 from "./photos/hero-desktop-2560.avif";
import heroDesktopJpeg from "./photos/hero-desktop.jpg";
import heroPhone1280 from "./photos/hero-phone-1280.avif";
import heroPhone640 from "./photos/hero-phone-640.avif";
import heroPhoneJpeg from "./photos/hero-phone.jpg";
import houseDesktop1960 from "./photos/house-desktop-1960.avif";
import houseDesktop3008 from "./photos/house-desktop-3008.avif";
import houseDesktopJpeg from "./photos/house-desktop.jpg";
import housePhone from "./photos/house-phone.avif";
import housePhoneJpeg from "./photos/house-phone.jpg";
import portraitBakery from "./photos/portrait-bakery.avif";
import portraitBakeryJpeg from "./photos/portrait-bakery.jpg";
import portraitGreg from "./photos/portrait-greg.avif";
import portraitGregJpeg from "./photos/portrait-greg.jpg";
import portraitMegan from "./photos/portrait-megan.avif";
import portraitMeganJpeg from "./photos/portrait-megan.jpg";
import portraitRachel from "./photos/portrait-rachel.avif";
import portraitRachelJpeg from "./photos/portrait-rachel.jpg";
import pricingDesktop from "./photos/pricing-desktop.avif";
import pricingDesktopJpeg from "./photos/pricing-desktop.jpg";
import pricingPhone from "./photos/pricing-phone.avif";
import pricingPhoneJpeg from "./photos/pricing-phone.jpg";
import reachDesktop from "./photos/reach-desktop.avif";
import reachDesktopJpeg from "./photos/reach-desktop.jpg";
import reachPhone from "./photos/reach-phone.avif";
import reachPhoneJpeg from "./photos/reach-phone.jpg";
import scoreDesktop from "./photos/score-desktop.avif";
import scoreDesktopJpeg from "./photos/score-desktop.jpg";
import scorePhone from "./photos/score-phone.avif";
import scorePhoneJpeg from "./photos/score-phone.jpg";
import setup from "./photos/setup.avif";
import setupJpeg from "./photos/setup.jpg";
import signalDesktop from "./photos/signal-desktop.avif";
import signalDesktopJpeg from "./photos/signal-desktop.jpg";
import signalPhone from "./photos/signal-phone.avif";
import signalPhoneJpeg from "./photos/signal-phone.jpg";

interface LandingPhotoFile {
  src: string;
  width: number;
}

export interface LandingPhotoCrop {
  avif: readonly LandingPhotoFile[];
  jpeg: StaticImageData;
  sizes: string;
}

export interface LandingPhotoSources {
  desktop: LandingPhotoCrop;
  phone?: LandingPhotoCrop & {
    media: string;
  };
}

const UNDER_SM = "(width < 40rem)";
const UNDER_TILE = "(width < 46.875rem)";

export const HERO_PHOTO: LandingPhotoSources = {
  desktop: {
    avif: [
      { src: heroDesktop1440.src, width: 1440 },
      { src: heroDesktop1920.src, width: 1920 },
      { src: heroDesktop2560.src, width: 2560 },
    ],
    jpeg: heroDesktopJpeg,
    sizes: "max(1440px, 100vw)",
  },
  phone: {
    avif: [
      { src: heroPhone640.src, width: 640 },
      { src: heroPhone1280.src, width: 1280 },
    ],
    jpeg: heroPhoneJpeg,
    media: UNDER_SM,
    sizes: "640px",
  },
};

export const SIGNAL_PHOTO: LandingPhotoSources = {
  desktop: {
    avif: [{ src: signalDesktop.src, width: 1380 }],
    jpeg: signalDesktopJpeg,
    sizes: "690px",
  },
  phone: {
    avif: [{ src: signalPhone.src, width: 815 }],
    jpeg: signalPhoneJpeg,
    media: UNDER_TILE,
    sizes: "440px",
  },
};

export const SCORE_PHOTO: LandingPhotoSources = {
  desktop: {
    avif: [{ src: scoreDesktop.src, width: 1380 }],
    jpeg: scoreDesktopJpeg,
    sizes: "690px",
  },
  phone: {
    avif: [{ src: scorePhone.src, width: 880 }],
    jpeg: scorePhoneJpeg,
    media: UNDER_TILE,
    sizes: "440px",
  },
};

export const REACH_PHOTO: LandingPhotoSources = {
  desktop: {
    avif: [{ src: reachDesktop.src, width: 1380 }],
    jpeg: reachDesktopJpeg,
    sizes: "690px",
  },
  phone: {
    avif: [{ src: reachPhone.src, width: 880 }],
    jpeg: reachPhoneJpeg,
    media: UNDER_TILE,
    sizes: "440px",
  },
};

export const SETUP_PHOTO: LandingPhotoSources = {
  desktop: { avif: [{ src: setup.src, width: 2400 }], jpeg: setupJpeg, sizes: "1200px" },
};

export const PRICING_PHOTO: LandingPhotoSources = {
  desktop: {
    avif: [{ src: pricingDesktop.src, width: 996 }],
    jpeg: pricingDesktopJpeg,
    sizes: "498px",
  },
  phone: {
    avif: [{ src: pricingPhone.src, width: 996 }],
    jpeg: pricingPhoneJpeg,
    media: UNDER_SM,
    sizes: "498px",
  },
};

export const HOUSE_PHOTO: LandingPhotoSources = {
  desktop: {
    avif: [
      { src: houseDesktop1960.src, width: 1960 },
      { src: houseDesktop3008.src, width: 3008 },
    ],
    jpeg: houseDesktopJpeg,
    sizes: "max(100vw, 770px + (100vw - 390px) * 0.638)",
  },
  phone: {
    avif: [{ src: housePhone.src, width: 1280 }],
    jpeg: housePhoneJpeg,
    media: UNDER_SM,
    sizes: "max(100.2vw, calc(402px + (100vw - 390px) * 0.333))",
  },
};

function portraitPhoto(avif: StaticImageData, jpeg: StaticImageData): LandingPhotoSources {
  return { desktop: { avif: [{ src: avif.src, width: 144 }], jpeg, sizes: "48px" } };
}

export const PORTRAIT_PHOTOS: Record<LandingPortrait, LandingPhotoSources> = {
  bakery: portraitPhoto(portraitBakery, portraitBakeryJpeg),
  greg: portraitPhoto(portraitGreg, portraitGregJpeg),
  megan: portraitPhoto(portraitMegan, portraitMeganJpeg),
  rachel: portraitPhoto(portraitRachel, portraitRachelJpeg),
};
