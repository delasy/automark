export interface SidebarIconProps {
  className?: string;
}

export function SidebarIcon({ className }: Readonly<SidebarIconProps>) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      data-slot="icon"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M9.25 3.75v16.5M6.5 3.75h11A2.75 2.75 0 0 1 20.25 6.5v11a2.75 2.75 0 0 1-2.75 2.75h-11A2.75 2.75 0 0 1 3.75 17.5v-11A2.75 2.75 0 0 1 6.5 3.75Z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
