import { cn, touchTarget as touchTargetClass } from "../utils.js";

export type ButtonVariant =
  "solid" | "outline" | "plain" | "link" | "bare" | "inline" | "row" | "secondary" | "elevated";
export type ButtonColor = "primary" | "neutral" | "strong" | "danger";
export type ButtonSize = "xs" | "sm" | "md" | "lg" | "xl" | "hero" | "tile";
export type ButtonShape = "pill";

const pillStyles = cn(
  "rounded-full px-4",
  "aria-disabled:cursor-not-allowed aria-disabled:bg-bg-control aria-disabled:text-fg-faint",
  "aria-disabled:opacity-100 aria-disabled:inset-ring aria-disabled:inset-ring-border",
  "aria-disabled:hover:bg-bg-control",
);

function pillShapeStyles(variant: ButtonVariant, color: ButtonColor, size: ButtonSize): string {
  return cn(
    pillStyles,
    size === "sm" ? "pr-3.5 pl-3 text-xs/4" : "",
    variant === "outline" && color !== "primary" && color !== "danger" ? "inset-ring-border" : "",
  );
}

const sizeStyles: Record<ButtonSize, string> = {
  xs: cn("h-6 gap-1 px-2 text-xs/5"),
  sm: cn("h-8 px-3"),
  md: cn("h-9 px-3.5"),
  lg: cn("h-10 px-5"),
  xl: cn("h-12 px-6 text-base"),
  hero: cn("h-11 gap-2 px-4.5 text-card"),
  tile: cn(
    "flex-col items-start justify-start gap-1.5 rounded-card px-3.5 py-3",
    "text-left text-dense/4.5 font-normal whitespace-normal",
  ),
};

const linkSizeStyles: Record<ButtonSize, string> = {
  xs: cn("text-xs"),
  sm: cn("text-sm"),
  md: cn("text-sm"),
  lg: cn("text-sm"),
  xl: cn("text-base"),
  hero: cn("text-card"),
  tile: cn("text-sm"),
};

const solidNeutralStyles = cn("bg-fg text-bg hover:bg-fg-step");
const outlineNeutralStyles = cn(
  "bg-bg-control text-fg inset-ring inset-ring-border-strong",
  "hover:bg-bg-control-hover data-popup-open:bg-bg-control-hover",
);
const elevatedStyles = cn(
  "bg-bg-control text-fg shadow-control ring ring-border-strong hover:bg-bg-control-hover",
);
const secondaryNeutralStyles = cn(
  "bg-bg-hover text-fg hover:bg-bg-press data-popup-open:bg-bg-press",
);

const variantStyles: Record<`${ButtonVariant}-${ButtonColor}`, string> = {
  "solid-primary": cn("bg-accent text-accent-fg hover:bg-accent-hover"),
  "solid-neutral": solidNeutralStyles,
  "solid-strong": solidNeutralStyles,
  "solid-danger": cn("bg-danger text-bg hover:bg-danger-hover"),
  "outline-primary": cn("text-accent-ink inset-ring inset-ring-accent-line hover:bg-accent-tint"),
  "outline-neutral": outlineNeutralStyles,
  "outline-strong": outlineNeutralStyles,
  "outline-danger": cn("text-danger-ink inset-ring inset-ring-danger-line hover:bg-danger-tint"),
  "plain-primary": cn("text-accent-ink hover:bg-accent-tint"),
  "plain-neutral": cn(
    "text-fg-muted hover:bg-bg-hover hover:text-fg",
    "data-popup-open:bg-bg-hover data-popup-open:text-fg",
  ),
  "plain-strong": cn("text-fg hover:bg-bg-hover data-popup-open:bg-bg-hover"),
  "plain-danger": cn("text-danger-ink hover:bg-danger-tint"),
  "secondary-primary": cn("bg-accent-tint text-accent-ink hover:bg-accent-tint-hover"),
  "secondary-neutral": secondaryNeutralStyles,
  "secondary-strong": secondaryNeutralStyles,
  "secondary-danger": cn("bg-danger-tint text-danger-ink hover:bg-danger-tint-hover"),
  "link-primary": cn("text-accent-ink decoration-current/45"),
  "link-neutral": cn("text-fg-muted hover:text-fg"),
  "link-strong": cn("text-fg"),
  "link-danger": cn("text-danger-ink"),
  "bare-primary": cn("text-accent-ink"),
  "bare-neutral": cn("text-fg-muted hover:text-fg"),
  "bare-strong": cn("text-fg"),
  "bare-danger": cn("text-danger-ink"),
  "inline-primary": cn("text-accent-ink decoration-current/45 hover:decoration-current"),
  "inline-neutral": cn("decoration-current/45 hover:decoration-current"),
  "inline-strong": cn("text-fg decoration-current/45 hover:decoration-current"),
  "inline-danger": cn("text-danger-ink decoration-current/45 hover:decoration-current"),
  "row-primary": cn("hover:bg-accent-tint"),
  "row-neutral": cn("hover:bg-bg-elevated"),
  "row-strong": cn("hover:bg-bg-hover active:bg-bg-press"),
  "row-danger": cn("hover:bg-danger-tint"),
  "elevated-primary": elevatedStyles,
  "elevated-neutral": elevatedStyles,
  "elevated-strong": elevatedStyles,
  "elevated-danger": elevatedStyles,
};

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
    return cn("cursor-pointer justify-start rounded-md text-left transition-colors");
  }

  if (variant === "link") {
    return cn(
      "rounded-chip font-normal underline decoration-transparent decoration-1 underline-offset-3",
      "transition-[color,text-decoration-color] duration-150 ease-quick hover:decoration-current",
      linkSizeStyles[size],
    );
  }

  return cn(
    "shrink-0 cursor-pointer rounded-md text-sm/5 font-medium whitespace-nowrap select-none",
    pressMotion,
    "[&_kbd]:inline-grid [&_kbd]:h-4.5 [&_kbd]:min-w-4.5 [&_kbd]:place-items-center [&_kbd]:rounded-sm",
    "[&_kbd]:px-1 [&_kbd]:font-mono [&_kbd]:text-label/none [&_kbd]:font-medium",
    "[&_kbd]:inset-ring [&_kbd]:inset-ring-current/16",
    sizeStyles[size],
  );
}

function ctaStyles(variant: ButtonVariant, color: ButtonColor): string {
  if (isTextButtonVariant(variant)) {
    return "";
  }

  return variant === "solid" && color === "primary"
    ? cn("rounded-md bg-cta text-cta-fg hover:bg-cta-hover")
    : cn("rounded-md");
}

interface ButtonClassOptions {
  className: string | undefined;
  color: ButtonColor;
  cta: boolean;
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
  variant: ButtonVariant;
}

function focusRingStyles({ insetFocus, stretched, variant }: Readonly<FocusRingOptions>): string {
  if (stretched) {
    return cn(
      "static after:absolute after:inset-0 after:rounded-md focus-visible:outline-none",
      "focus-visible:after:outline-2 focus-visible:after:outline-accent",
      insetFocus ? "focus-visible:after:-outline-offset-2" : "focus-visible:after:outline-offset-2",
    );
  }

  return cn(
    "focus-visible:outline-2 focus-visible:outline-accent",
    variant === "inline" ? "focus-visible:outline-offset-1" : "focus-visible:outline-offset-2",
    insetFocus ? "focus-visible:-outline-offset-2" : "",
  );
}

export function buttonClassName(options: Readonly<ButtonClassOptions>): string {
  const { className, color, cta, insetFocus, shape, size, stretched, touchTarget, variant } =
    options;

  return cn(
    variant === "inline"
      ? cn(
          "inline max-w-full cursor-pointer rounded-sm text-left wrap-anywhere underline decoration-1",
          "underline-offset-3 transition-[text-decoration-color] duration-150 ease-quick",
        )
      : cn("relative inline-flex items-center justify-center gap-1.5", shapeStyles(variant, size)),
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:opacity-45",
    touchTarget ? touchTargetClass : "",
    focusRingStyles({ insetFocus, stretched, variant }),
    variantStyles[`${variant}-${color}`],
    cta ? ctaStyles(variant, color) : "",
    shape === "pill" ? pillShapeStyles(variant, color, size) : "",
    className,
  );
}
