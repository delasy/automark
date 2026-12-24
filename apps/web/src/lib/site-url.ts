import type { Metadata } from "next";
import { clientEnv } from "../env/client";
import { brandHeadline, brandName } from "./brand";

const trailingSlashesRegex = /\/+$/;

const OG_IMAGE_PATH = "/images/og.jpg?v=20261224";

const OG_IMAGE_WIDTH = 1200;
const OG_IMAGE_HEIGHT = 630;

interface OpenGraphImage {
  alt: string;
  height: number;
  url: string;
  width: number;
}

type CanonicalMetadata = Pick<Metadata, "alternates" | "openGraph">;

export const siteBaseUrl = clientEnv.NEXT_PUBLIC_APP_URL.replace(trailingSlashesRegex, "");

export function siteUrl(path: string): string {
  return path === "/" ? siteBaseUrl : `${siteBaseUrl}${path}`;
}

export const openGraphImages: OpenGraphImage[] = [
  {
    url: OG_IMAGE_PATH,
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    alt: `${brandName} - ${brandHeadline}`,
  },
];

export function canonicalPageMetadata(path: string): CanonicalMetadata {
  const url = siteUrl(path);

  return {
    alternates: { canonical: url },
    openGraph: {
      images: openGraphImages,
      type: "website",
      url,
    },
  };
}
