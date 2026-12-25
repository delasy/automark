import { cn, touchTarget as touchTargetClass } from "../utils.js";

export type ButtonVariant =
  | "solid"
  | "outline"
  | "plain"
  | "link"
  | "bare"
  | "inline"
  | "row"
  | "secondary"
  | "elevated"
  | "inverse"
  | "marketing"
  | "marketing-chip"
  | "marketing-flat"
  | "marketing-night"
  | "marketing-tint";
export type ButtonColor = "primary" | "neutral" | "strong" | "danger";
export type ButtonSize =
  | "xs"
  | "sm"
  | "md"
  | "lg"
  | "dialog"
  | "strip"
  | "tile"
  | "marketing"
  | "marketing-chip"
  | "marketing-sm";
export type ButtonShape = "pill";

const pillStyles = cn("rounded-full px-4");

const sizeStyles: Record<ButtonSize, string> = {
  xs: cn("h-6 gap-1 rounded-chip px-2 text-xs/5 [&_[data-slot=icon]]:size-3.5"),
  sm: cn("h-8 rounded-control-sm px-3 text-label/5"),
  md: cn("h-9 rounded-control px-3.5 text-sm/5"),
  lg: cn("h-11 rounded-control-lg px-4.5 text-card/5 [&_[data-slot=icon]]:size-4.75"),
  dialog: cn(
    "h-9 rounded-control px-3.5 text-sm/5",
    "max-sm:h-11 max-sm:rounded-control-lg max-sm:text-card/5",
  ),
  strip: cn(
    "h-9 rounded-control px-3.5 text-sm/5",
    "sm:h-8 sm:rounded-control-sm sm:px-3 sm:text-label/5",
  ),
  tile: cn(
    "flex-col items-start justify-start gap-1.5 rounded-card px-3.5 py-3",
    "text-left text-dense/4.5 font-normal whitespace-normal",
  ),
  marketing: cn(
    "h-12 rounded-landing-control px-6 text-base/6 tracking-normal",
    "sm:h-11 sm:text-card/5.5 [&_[data-slot=icon]]:size-3.5",
  ),
  "marketing-chip": cn(
    "h-12 rounded-landing-tile rounded-br-landing-tail px-4.75 text-card/5.5 tracking-landing-ui",
    "max-[22.5rem]:px-4 max-[22.5rem]:text-sm/5",
  ),
  "marketing-sm": cn(
    "h-10 gap-1.5 rounded-landing-button-sm px-3.5 text-sm/5 tracking-normal lg:h-9",
  ),
};

const linkSizeStyles: Record<ButtonSize, string> = {
  xs: cn("text-xs"),
  sm: cn("text-label/5"),
  md: cn("text-sm"),
  lg: cn("text-sm"),
  dialog: cn("text-sm"),
  strip: cn("text-sm"),
  tile: cn("text-sm"),
  marketing: cn("text-sm"),
  "marketing-chip": cn("text-sm"),
  "marketing-sm": cn("text-sm"),
};

const solidNeutralStyles = cn("bg-fg text-bg hover:bg-fg-soft");
const whiteStyles = cn(
  "bg-bg-control text-fg shadow-control",
  "hover:bg-bg-control-hover data-popup-open:bg-bg-control-hover",
);
const inverseStyles = cn(
  "bg-bg-control text-accent hover:bg-accent-wash focus-visible:outline-accent-fg",
);
const secondaryNeutralStyles = cn(
  "bg-bg-hover text-fg hover:bg-bg-press data-popup-open:bg-bg-press",
);

const marketingFocusStyles = cn(
  "focus-visible:outline-3 focus-visible:outline-offset-0 focus-visible:outline-landing-focus",
  "aria-expanded:outline-3 aria-expanded:outline-landing-focus",
);
const marketingAccentStyles = cn(
  "bg-accent text-accent-fg hover:bg-landing-accent-hover",
  marketingFocusStyles,
);
const marketingWhiteStyles = cn("bg-bg text-fg", marketingFocusStyles);
const marketingNightFocusStyles = cn(
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
  "aria-expanded:outline-2 aria-expanded:outline-offset-2 aria-expanded:outline-white",
);
const marketingStyles = cn(marketingAccentStyles, "shadow-landing-cta");
const marketingChipStyles = cn(
  "bg-white/60 text-accent-ink inset-ring inset-ring-white/85 hover:bg-white",
  marketingFocusStyles,
);
const marketingFlatStyles = cn(marketingAccentStyles, "shadow-landing-cta-flat");
const marketingNightStyles = cn(
  "bg-accent text-accent-fg shadow-landing-cta-night hover:bg-landing-accent-hover",
  marketingNightFocusStyles,
);
const marketingTintStyles = cn(
  "bg-landing-tint text-fg hover:bg-landing-soon",
  marketingFocusStyles,
);

const variantStyles: Record<`${ButtonVariant}-${ButtonColor}`, string> = {
  "solid-primary": cn("bg-accent text-accent-fg shadow-solid hover:bg-accent-hover"),
  "solid-neutral": solidNeutralStyles,
  "solid-strong": solidNeutralStyles,
  "solid-danger": cn("bg-danger text-bg shadow-solid-danger hover:bg-danger-hover"),
  "outline-primary": whiteStyles,
  "outline-neutral": whiteStyles,
  "outline-strong": whiteStyles,
  "outline-danger": cn("bg-bg-control text-danger ring ring-danger-line hover:bg-danger-note"),
  "plain-primary": cn("text-accent hover:bg-accent-wash"),
  "plain-neutral": cn(
    "text-fg-soft hover:bg-bg-hover hover:text-fg [&_[data-slot=icon]]:text-sidebar-icon",
    "data-popup-open:bg-bg-hover data-popup-open:text-fg",
  ),
  "plain-strong": cn("text-fg hover:bg-bg-hover data-popup-open:bg-bg-hover"),
  "plain-danger": cn("text-danger hover:bg-danger-note"),
  "secondary-primary": cn("bg-accent-tint text-accent-ink hover:bg-accent-tint-hover"),
  "secondary-neutral": secondaryNeutralStyles,
  "secondary-strong": secondaryNeutralStyles,
  "secondary-danger": cn("bg-danger-tint text-danger-ink hover:bg-danger-tint-hover"),
  "link-primary": cn("font-medium text-accent"),
  "link-neutral": cn("text-fg-muted hover:text-fg"),
  "link-strong": cn("text-fg"),
  "link-danger": cn("text-danger"),
  "bare-primary": cn("text-accent"),
  "bare-neutral": cn("text-fg-muted hover:text-fg"),
  "bare-strong": cn("text-fg"),
  "bare-danger": cn("text-danger"),
  "inline-primary": cn("text-accent"),
  "inline-neutral": "",
  "inline-strong": cn("text-fg"),
  "inline-danger": cn("text-danger"),
  "row-primary": cn("hover:bg-accent-wash"),
  "row-neutral": cn("hover:bg-bg-elevated"),
  "row-strong": cn("hover:bg-bg-hover active:bg-bg-press"),
  "row-danger": cn("hover:bg-danger-note"),
  "elevated-primary": whiteStyles,
  "elevated-neutral": whiteStyles,
  "elevated-strong": whiteStyles,
  "elevated-danger": whiteStyles,
  "inverse-primary": inverseStyles,
  "inverse-neutral": inverseStyles,
  "inverse-strong": inverseStyles,
  "inverse-danger": inverseStyles,
  "marketing-primary": marketingStyles,
  "marketing-neutral": cn(marketingWhiteStyles, "shadow-landing-button"),
  "marketing-strong": marketingStyles,
  "marketing-danger": marketingStyles,
  "marketing-chip-primary": marketingChipStyles,
  "marketing-chip-neutral": marketingChipStyles,
  "marketing-chip-strong": marketingChipStyles,
  "marketing-chip-danger": marketingChipStyles,
  "marketing-flat-primary": marketingFlatStyles,
  "marketing-flat-neutral": cn(marketingWhiteStyles, "shadow-landing-button-flat"),
  "marketing-flat-strong": marketingFlatStyles,
  "marketing-flat-danger": marketingFlatStyles,
  "marketing-night-primary": marketingNightStyles,
  "marketing-night-neutral": cn(
    "bg-bg text-fg shadow-landing-button-night",
    marketingNightFocusStyles,
  ),
  "marketing-night-strong": marketingNightStyles,
  "marketing-night-danger": marketingNightStyles,
  "marketing-tint-primary": marketingTintStyles,
  "marketing-tint-neutral": marketingTintStyles,
  "marketing-tint-strong": marketingTintStyles,
  "marketing-tint-danger": marketingTintStyles,
};

const fadedDisabledStyles = cn("disabled:opacity-45 aria-disabled:opacity-45");
const filledDisabledStyles = cn(
  "not-aria-busy:disabled:bg-bg-disabled not-aria-busy:disabled:text-fg-faint",
  "not-aria-busy:disabled:shadow-none not-aria-busy:disabled:ring-0",
  "not-aria-busy:aria-disabled:bg-bg-disabled not-aria-busy:aria-disabled:text-fg-faint",
  "not-aria-busy:aria-disabled:shadow-none not-aria-busy:aria-disabled:ring-0",
);
const filledVariants: ReadonlySet<ButtonVariant> = new Set([
  "elevated",
  "inverse",
  "outline",
  "secondary",
  "solid",
]);

const textVariants: ReadonlySet<ButtonVariant> = new Set(["bare", "inline", "link", "row"]);

export function isTextButtonVariant(variant: ButtonVariant): boolean {
  return textVariants.has(variant);
}

export const pressMotion = cn("[transition:var(--transition-press)]");

function shapeStyles(variant: ButtonVariant, size: ButtonSize): string {
  if (variant === "bare") {
    return cn("cursor-pointer justify-start text-left", linkSizeStyles[size]);
  }

  if (variant === "row") {
    return cn("cursor-pointer justify-start rounded-control text-left transition-colors");
  }

  if (variant === "link") {
    return cn(
      "rounded-chip font-medium underline decoration-transparent decoration-1 underline-offset-3",
      "transition-[color,text-decoration-color] duration-150 ease-quick hover:decoration-current",
      "[&_[data-slot=icon]]:size-4 [&_[data-slot=icon]]:shrink-0",
      linkSizeStyles[size],
    );
  }

  return cn(
    "shrink-0 cursor-pointer gap-1.75 font-medium whitespace-nowrap select-none",
    "[&_[data-slot=icon]]:size-4.25 [&_[data-slot=icon]]:shrink-0",
    pressMotion,
    "[&_kbd]:inline-grid [&_kbd]:h-4.5 [&_kbd]:min-w-4.5 [&_kbd]:place-items-center [&_kbd]:rounded-sm",
    "[&_kbd]:px-1 [&_kbd]:font-sans [&_kbd]:text-kbd/none [&_kbd]:font-medium",
    "[&_kbd]:inset-ring [&_kbd]:inset-ring-current/16",
    sizeStyles[size],
  );
}

interface ButtonClassOptions {
  className: string | undefined;
  color: ButtonColor;
  insetFocus: boolean;
  shape: ButtonShape | undefined;
  size: ButtonSize;
  stretched: boolean;
  touchTarget: boolean;
  variant: ButtonVariant;
}

interface FocusRingOptions {
  insetFocus: boolean;
  stretched: boolean;
}

function focusRingStyles({ insetFocus, stretched }: Readonly<FocusRingOptions>): string {
  if (stretched) {
    return cn(
      "static after:absolute after:inset-0 after:rounded-control focus-visible:outline-none",
      "focus-visible:after:outline-2 focus-visible:after:outline-accent",
      insetFocus ? "focus-visible:after:-outline-offset-2" : "focus-visible:after:outline-offset-2",
    );
  }

  return cn(
    "focus-visible:outline-2 focus-visible:outline-accent",
    insetFocus ? "focus-visible:-outline-offset-2" : "focus-visible:outline-offset-2",
  );
}

export function buttonClassName(options: Readonly<ButtonClassOptions>): string {
  const { className, color, insetFocus, shape, size, stretched, touchTarget, variant } = options;

  return cn(
    variant === "inline"
      ? cn(
          "inline max-w-full cursor-pointer rounded-sm text-left font-medium wrap-anywhere underline",
          "decoration-transparent decoration-1 underline-offset-3 hover:decoration-current",
          "transition-[text-decoration-color] duration-150 ease-quick",
        )
      : cn("relative inline-flex items-center justify-center gap-1.5", shapeStyles(variant, size)),
    "disabled:pointer-events-none",
    touchTarget ? touchTargetClass : "",
    focusRingStyles({ insetFocus, stretched }),
    variantStyles[`${variant}-${color}`],
    filledVariants.has(variant) ? filledDisabledStyles : fadedDisabledStyles,
    shape === "pill" ? pillStyles : "",
    className,
  );
}
