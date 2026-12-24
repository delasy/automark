import { useId } from "react";
import { cn } from "../utils.js";

export type PeaksVariant = "banner" | "page";

export interface PeaksProps {
  className?: string;
  variant?: PeaksVariant;
}

const SOLID_PEAK_PATHS = [
  "M-60 640 222 224Q250 184 278 224L560 640Z",
  "M800 640 1158 98Q1190 50 1222 98L1580 640Z",
];
const FAINT_PEAK_PATH = "M490 640 678 342Q700 308 722 342L910 640Z";

const VIEW_BOXES: Record<PeaksVariant, string> = {
  banner: "0 0 460 230",
  page: "0 0 1440 520",
};

function PagePeaks() {
  const fadeId = useId();
  const fill = `url(#${fadeId})`;

  return (
    <>
      <defs>
        <linearGradient id={fadeId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {SOLID_PEAK_PATHS.map((path) => (
        <path d={path} fill={fill} key={path} />
      ))}
      <path d={FAINT_PEAK_PATH} fill={fill} opacity={0.7} />
    </>
  );
}

function BannerPeaks() {
  return (
    <>
      <path d="M-20 250 118 62Q136 38 154 62L292 250Z" fill="#ffffff" opacity={0.14} />
      <path d="M150 250 318 26Q338 0 358 26L526 250Z" fill="#ffffff" opacity={0.2} />
    </>
  );
}

export function Peaks({ className, variant = "page" }: Readonly<PeaksProps>) {
  return (
    <svg
      aria-hidden="true"
      className={cn("pointer-events-none", className)}
      fill="none"
      viewBox={VIEW_BOXES[variant]}
      xmlns="http://www.w3.org/2000/svg"
    >
      {variant === "page" ? <PagePeaks /> : <BannerPeaks />}
    </svg>
  );
}
