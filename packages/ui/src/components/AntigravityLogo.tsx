import { GlowLogo, type Glow } from "./GlowLogo.js";
import type { LogoProps } from "./Logo.js";

const OUTLINE =
  "M175.28 181.64C185.19 189.07 200.06 184.12 186.43 170.48C145.54 130.83 154.21 21.78 103.4 21.78C52.6 21.78 61.27 130.83 20.38 170.48C5.51 185.35 21.62 189.07 31.53 181.64C69.95 155.61 67.47 109.76 103.4 109.76C139.34 109.76 136.86 155.61 175.28 181.64Z";

const GLOWS: readonly Glow[] = [
  {
    blur: 8.11,
    region: { height: 129.48, width: 146.13, x: -9.66, y: -73.47 },
    shape: (
      <ellipse
        cx={48.41}
        cy={56.95}
        fill="#FFE432"
        rx={48.41}
        ry={56.95}
        transform="matrix(-0.1128 0.9936 -0.9936 -0.1128 125.45 -50.4)"
      />
    ),
  },
  {
    blur: 39.19,
    region: { height: 282.25, width: 284.72, x: 47.34, y: -83.91 },
    shape: (
      <ellipse
        cx={189.7}
        cy={57.21}
        fill="#FC413D"
        rx={62.67}
        ry={64.05}
        transform="rotate(76.92 189.7 57.21)"
      />
    ),
  },
  {
    blur: 33.31,
    region: { height: 267.56, width: 300.39, x: -146.28, y: -62.67 },
    shape: (
      <ellipse
        cx={3.91}
        cy={71.11}
        fill="#00B95C"
        rx={65.5}
        ry={84.85}
        transform="rotate(74.13 3.91 71.11)"
      />
    ),
  },
  {
    blur: 33.31,
    region: { height: 267.56, width: 300.39, x: -146.28, y: -62.67 },
    shape: (
      <ellipse
        cx={3.91}
        cy={71.11}
        fill="#00B95C"
        rx={65.5}
        ry={84.85}
        transform="rotate(74.13 3.91 71.11)"
      />
    ),
  },
  {
    blur: 33.31,
    region: { height: 268.13, width: 268.41, x: -125.64, y: -60.35 },
    shape: (
      <ellipse
        cx={8.57}
        cy={73.71}
        fill="#00B95C"
        rx={64.2}
        ry={70.67}
        transform="rotate(45.61 8.57 73.71)"
      />
    ),
  },
  {
    blur: 31.66,
    region: { height: 249.7, width: 245.61, x: 22.85, y: 80.42 },
    shape: (
      <ellipse
        cx={145.65}
        cy={205.27}
        fill="#3186FF"
        rx={61.64}
        ry={59.36}
        transform="rotate(76.92 145.65 205.27)"
      />
    ),
  },
  {
    blur: 28.69,
    region: { height: 258.74, width: 263.93, x: -29.96, y: -144.74 },
    shape: (
      <ellipse
        cx={71.3}
        cy={75.21}
        fill="#FBBC04"
        rx={71.3}
        ry={75.21}
        transform="matrix(-0.4095 0.9123 -0.9123 -0.4095 199.82 -49.62)"
      />
    ),
  },
  {
    blur: 25.62,
    region: { height: 342.19, width: 331.76, x: -73.13, y: 11.98 },
    shape: (
      <path
        d="M-9.81 300.6C-48.86 285.27 17.87 159.16 34.46 116.9C51.05 74.63 96.15 52.8 135.2 68.12C174.24 83.45 220.52 167.87 203.93 210.14C187.34 252.4 29.23 315.93-9.81 300.6Z"
        fill="#3186FF"
      />
    ),
  },
  {
    blur: 22.93,
    region: { height: 176.16, width: 183.86, x: 92.83, y: 19.57 },
    shape: (
      <path
        d="M226.76 143.64C216.31 155.84 189.03 149.62 165.83 129.74C142.63 109.87 132.3 83.87 142.76 71.67C153.21 59.47 180.49 65.69 203.68 85.56C226.88 105.44 237.21 131.44 226.76 143.64Z"
        fill="#749BFF"
      />
    ),
  },
  {
    blur: 19.36,
    region: { height: 220.49, width: 246.39, x: 58.27, y: -77.09 },
    shape: (
      <ellipse
        cx={181.46}
        cy={33.15}
        fill="#FC413D"
        rx={93.98}
        ry={58.42}
        transform="rotate(34.08 181.46 33.15)"
      />
    ),
  },
  {
    blur: 23.97,
    region: { height: 191.59, width: 162.32, x: -46.52, y: -50.34 },
    shape: (
      <ellipse
        cx={34.64}
        cy={45.46}
        fill="#FFEE48"
        rx={50.36}
        ry={29.29}
        transform="rotate(112.52 34.64 45.46)"
      />
    ),
  },
];

export function AntigravityLogo({ className }: Readonly<LogoProps>) {
  return <GlowLogo className={className} glows={GLOWS} outline={OUTLINE} size={207} />;
}
