import type { StaticImageData } from "next/image";
import cabinDesktop from "./photos/cabin-desktop.avif";
import cabinDesktopJpeg from "./photos/cabin-desktop.jpg";
import cabinOffSign from "./photos/cabin-off-sign.avif";
import cabinOffWindow from "./photos/cabin-off-window.avif";
import cabinPhone from "./photos/cabin-phone.avif";
import cabinPhoneJpeg from "./photos/cabin-phone.jpg";
import footerDesktop from "./photos/footer-desktop.avif";
import footerDesktopJpeg from "./photos/footer-desktop.jpg";
import footerPhone from "./photos/footer-phone.avif";
import footerPhoneJpeg from "./photos/footer-phone.jpg";
import heroDesktop1440 from "./photos/hero-desktop-1440.avif";
import heroDesktop1920 from "./photos/hero-desktop-1920.avif";
import heroDesktop2560 from "./photos/hero-desktop-2560.avif";
import heroDesktopJpeg from "./photos/hero-desktop.jpg";
import heroPhone1280 from "./photos/hero-phone-1280.avif";
import heroPhone640 from "./photos/hero-phone-640.avif";
import heroPhoneJpeg from "./photos/hero-phone.jpg";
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

/** Turbopack cannot read an AVIF's size and answers 100x100, so `width` is written out here. */
interface LandingPhotoFile {
  src: string;
  width: number;
}

export interface LandingPhotoCrop {
  avif: readonly LandingPhotoFile[];
  jpeg: StaticImageData;
  /** The width the crop is shown at, as the `sizes` attribute. */
  sizes: string;
}

export interface LandingPhotoSources {
  desktop: LandingPhotoCrop;
  phone?: LandingPhotoCrop & {
    /** The widths that get the phone crop. */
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

export const CABIN_PHOTO: LandingPhotoSources = {
  desktop: {
    avif: [{ src: cabinDesktop.src, width: 3008 }],
    jpeg: cabinDesktopJpeg,
    sizes: "max(100vw, clamp(1180px, 1180px + (100vw - 390px) * 0.998, 2228px))",
  },
  phone: {
    avif: [{ src: cabinPhone.src, width: 1280 }],
    jpeg: cabinPhoneJpeg,
    media: UNDER_SM,
    sizes: "640px",
  },
};

export const CABIN_WINDOW_OFF = cabinOffWindow.src;

export const CABIN_SIGN_OFF = cabinOffSign.src;

export const FOOTER_PHOTO: LandingPhotoSources = {
  desktop: {
    avif: [{ src: footerDesktop.src, width: 3060 }],
    jpeg: footerDesktopJpeg,
    sizes: "max(1530px, 100vw)",
  },
  phone: {
    avif: [{ src: footerPhone.src, width: 1280 }],
    jpeg: footerPhoneJpeg,
    media: UNDER_SM,
    sizes: "640px",
  },
};
