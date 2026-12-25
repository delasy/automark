import { cn } from "@huglead/ui";

const halfClassName = cn(
  "pointer-events-none absolute top-3 w-1/2 overflow-x-clip opacity-0 sm:top-4",
  "transition-opacity delay-(--move-delay) duration-300 ease-quick",
  "group-data-bar/header:opacity-100",
  "before:absolute before:top-0 before:h-14 before:w-screen before:rounded-landing-panel",
  "before:shadow-landing-bar",
  "before:transition-[translate,scale] before:delay-(--move-delay) before:duration-300",
  "before:origin-top before:-translate-y-3 before:scale-y-[calc(64/56)] before:ease-travel",
  "sm:before:-translate-y-4 lg:before:scale-y-[calc(72/56)]",
  "group-data-bar/header:before:translate-none group-data-bar/header:before:scale-none",
);

/**
 * The header's glass, which narrows from the whole header to the bar without changing its layout.
 * A clip cuts the pane to size. It would cut the hairline and the shadow off too, so those are two
 * halves that slide together, each longer than its side of the screen and cut off at the middle.
 */
export function LandingHeaderGlass() {
  return (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-(--top-side) top-0 h-18 landing-glass opacity-0",
          "[transition:opacity_300ms_var(--ease-quick)_var(--move-delay),clip-path_300ms_var(--ease-travel)_var(--move-delay)]",
          "[clip-path:inset(0_0_--spacing(2)_round_var(--radius-landing-panel))]",
          "lg:[clip-path:inset(0_round_var(--radius-landing-panel))]",
          "group-data-bar/header:opacity-100",
          "group-data-bar/header:[clip-path:inset(--spacing(3)_var(--slide)_--spacing(1)_round_var(--radius-landing-panel))]",
          "sm:group-data-bar/header:[clip-path:inset(--spacing(4)_var(--slide)_0_round_var(--radius-landing-panel))]",
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          halfClassName,
          "left-0 before:left-(--bar-side) before:-translate-x-(--slide)",
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          halfClassName,
          "right-0 before:right-(--bar-side) before:translate-x-(--slide)",
        )}
      />
    </>
  );
}
