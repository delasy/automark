import { GlowLogo, type Glow } from "./GlowLogo.js";
import type { LogoProps } from "./Logo.js";

const OUTLINE =
  "M32 0C32.67 0 33.26 0.46 33.42 1.11C33.92 3.1 34.58 5.04 35.39 6.93C37.51 11.86 40.42 16.18 44.12 19.88C47.82 23.57 52.14 26.49 57.07 28.61C58.96 29.42 60.9 30.08 62.89 30.58C63.54 30.74 64 31.33 64 32C64 32.67 63.54 33.25 62.89 33.42C60.9 33.92 58.96 34.57 57.07 35.39C52.14 37.51 47.82 40.42 44.12 44.12C40.42 47.82 37.51 52.13 35.39 57.07C34.58 58.96 33.92 60.9 33.42 62.89C33.26 63.54 32.67 64 32 64C31.33 64 30.74 63.54 30.58 62.89C30.08 60.9 29.42 58.96 28.61 57.07C26.49 52.13 23.58 47.82 19.88 44.12C16.18 40.42 11.86 37.51 6.93 35.39C5.04 34.57 3.1 33.92 1.11 33.42C0.46 33.25 0 32.67 0 32C0 31.33 0.46 30.74 1.11 30.58C3.1 30.08 5.04 29.42 6.93 28.61C11.86 26.49 16.18 23.57 19.88 19.88C23.58 16.18 26.49 11.86 28.61 6.93C29.42 5.04 30.08 3.1 30.58 1.11C30.74 0.46 31.33 0 32 0Z";

const GLOWS: readonly Glow[] = [
  {
    blur: 2.46,
    region: { height: 42.76, width: 38.87, x: -19.62, y: 12.9 },
    shape: (
      <ellipse
        cx={14.21}
        cy={16.72}
        fill="#FFE432"
        rx={14.21}
        ry={16.72}
        transform="matrix(0.9423 0.3346 -0.3347 0.9423 -7.98 13.77)"
      />
    ),
  },
  {
    blur: 11.89,
    region: { height: 85.16, width: 84.35, x: -15.12, y: -40.03 },
    shape: <ellipse cx={27.05} cy={2.55} fill="#FC413D" rx={18.39} ry={18.8} />,
  },
  {
    blur: 10.11,
    region: { height: 90.22, width: 78.92, x: -20.77, y: 11.48 },
    shape: (
      <ellipse
        cx={19.22}
        cy={24.9}
        fill="#00B95C"
        rx={19.22}
        ry={24.9}
        transform="matrix(0.9988 -0.0488 0.0488 0.9988 -1.73 32.66)"
      />
    ),
  },
  {
    blur: 10.11,
    region: { height: 90.22, width: 78.92, x: -20.77, y: 11.48 },
    shape: (
      <ellipse
        cx={19.22}
        cy={24.9}
        fill="#00B95C"
        rx={19.22}
        ry={24.9}
        transform="matrix(0.9988 -0.0488 0.0488 0.9988 -1.73 32.66)"
      />
    ),
  },
  {
    blur: 10.11,
    region: { height: 80.94, width: 79.19, x: -19.85, y: 14.97 },
    shape: (
      <ellipse
        cx={18.84}
        cy={20.74}
        fill="#00B95C"
        rx={18.84}
        ry={20.74}
        transform="matrix(0.8543 -0.5198 0.5198 0.8543 -7.14 47.51)"
      />
    ),
  },
  {
    blur: 9.61,
    region: { height: 73.27, width: 74.61, x: 29.16, y: -11.66 },
    shape: <ellipse cx={66.46} cy={24.98} fill="#3186FF" rx={18.09} ry={17.42} />,
  },
  {
    blur: 8.71,
    region: { height: 78.15, width: 77.54, x: -38.29, y: -16.27 },
    shape: (
      <ellipse
        cx={20.93}
        cy={22.08}
        fill="#FBBC04"
        rx={20.93}
        ry={22.08}
        transform="matrix(0.796 0.6053 -0.6053 0.796 -2.82 -7.43)"
      />
    ),
  },
  {
    blur: 7.77,
    region: { height: 76.9, width: 78.22, x: 7.78, y: -6.1 },
    shape: (
      <ellipse
        cx={24.13}
        cy={22.29}
        fill="#3186FF"
        rx={24.13}
        ry={22.29}
        transform="matrix(0.824 0.5665 -0.5665 0.824 39.63 0.31)"
      />
    ),
  },
  {
    blur: 6.96,
    region: { height: 51.48, width: 55.88, x: 13.21, y: -18.43 },
    shape: (
      <path
        d="M54.23-2.3C57.02 1.49 53.43 8.88 46.21 14.19C38.98 19.5 30.86 20.73 28.07 16.93C25.28 13.13 28.87 5.75 36.09 0.44C43.31-4.88 51.43-6.1 54.23-2.3Z"
        fill="#749BFF"
      />
    ),
  },
  {
    blur: 5.88,
    region: { height: 68.67, width: 70.2, x: -15.47, y: -31.03 },
    shape: (
      <ellipse
        cx={27.59}
        cy={17.15}
        fill="#FC413D"
        rx={27.59}
        ry={17.15}
        transform="matrix(0.7332 -0.68 0.6801 0.7332 -12.26 9.5)"
      />
    ),
  },
  {
    blur: 7.27,
    region: { height: 51.26, width: 55.14, x: -14.17, y: 20.47 },
    shape: (
      <ellipse
        cx={14.78}
        cy={8.6}
        fill="#FFEE48"
        rx={14.78}
        ry={8.6}
        transform="matrix(0.8132 0.582 -0.582 0.8132 6.38 30.51)"
      />
    ),
  },
];

export function GeminiLogo({ className }: Readonly<LogoProps>) {
  return <GlowLogo className={className} glows={GLOWS} outline={OUTLINE} size={64} />;
}
