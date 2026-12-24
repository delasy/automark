export interface LogoProps {
  className?: string;
}

export function Logo({ className }: Readonly<LogoProps>) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 256 256"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M21 230V20H61V85.88A78 78 0 0 1 177 154A20 20 0 0 1 137 154A38 38 0 0 0 61 154V230ZM235 78V154A78 78 0 0 1 79 154A20 20 0 0 1 119 154A38 38 0 0 0 195 154V78Z"
        fill="currentColor"
      />
    </svg>
  );
}
