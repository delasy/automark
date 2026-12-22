import NextLink from "next/link";
import {
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { AsyncButton, type ButtonStatus } from "./AsyncButton.js";
import {
  buttonClassName,
  type ButtonColor,
  type ButtonShape,
  type ButtonSize,
  type ButtonVariant,
  isTextButtonVariant,
} from "./button-styles.js";
import { trimToCap } from "./cap-trim.js";

export type { ButtonStatus };

interface BaseButtonProps {
  children?: ReactNode;
  className?: string;
  color?: ButtonColor;
  cta?: boolean;
  insetFocus?: boolean;
  shape?: ButtonShape;
  size?: ButtonSize;
  stretched?: boolean;
  touchTarget?: boolean;
  variant?: ButtonVariant;
}

interface ButtonAsButton
  extends
    BaseButtonProps,
    Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className" | "color"> {
  doneLabel?: ReactNode;
  failedLabel?: ReactNode;
  holdDone?: boolean;
  href?: never;
  ref?: Ref<HTMLButtonElement>;
  softDisabled?: boolean;
  status?: ButtonStatus;
}

interface ButtonAsLink
  extends
    BaseButtonProps,
    Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "children" | "className" | "color" | "href"> {
  disabled?: boolean;
  doneLabel?: never;
  failedLabel?: never;
  holdDone?: never;
  href: string;
  prefetch?: boolean | null;
  ref?: Ref<HTMLAnchorElement>;
  status?: never;
}

export type ButtonProps = ButtonAsButton | ButtonAsLink;

function faceLabel(variant: ButtonVariant, children: ReactNode): ReactNode {
  return isTextButtonVariant(variant) ? children : trimToCap(children);
}

export function Button(props: Readonly<ButtonProps>) {
  const variant = props.variant ?? "solid";
  const color = props.color ?? "primary";
  const size = props.size ?? "md";
  const touchTarget = props.touchTarget ?? true;

  const classes = buttonClassName({
    className: props.className,
    color,
    cta: props.cta === true,
    insetFocus: props.insetFocus === true,
    shape: props.shape,
    size,
    stretched: props.stretched === true,
    touchTarget,
    variant,
  });

  if ("href" in props && props.href !== undefined) {
    const {
      children,
      className: _cn,
      color: _c,
      cta: _cta,
      doneLabel: _d,
      failedLabel: _f,
      holdDone: _h,
      href,
      insetFocus: _if,
      ref,
      shape: _sh,
      size: _s,
      status: _st,
      stretched: _str,
      touchTarget: _t,
      variant: _v,
      ...rest
    } = props;

    return (
      <NextLink className={classes} href={href} ref={ref} {...rest}>
        {faceLabel(variant, children)}
      </NextLink>
    );
  }

  const {
    children,
    className: _cn,
    color: _c,
    cta: _cta,
    doneLabel,
    failedLabel,
    holdDone,
    insetFocus: _if,
    ref,
    shape: _sh,
    size: _s,
    softDisabled,
    status,
    stretched: _str,
    touchTarget: _t,
    type,
    variant: _v,
    ...rest
  } = props;

  if (status !== undefined) {
    return (
      <AsyncButton
        {...rest}
        aria-disabled={softDisabled === true || undefined}
        buttonRef={ref}
        className={classes}
        doneLabel={doneLabel ?? children}
        failedLabel={failedLabel ?? children}
        holdDone={holdDone === true}
        iconClassName={size === "xs" ? "size-3" : "size-4"}
        status={status}
        type={type ?? "button"}
      >
        {children}
      </AsyncButton>
    );
  }

  return (
    <button
      aria-disabled={softDisabled === true || undefined}
      className={classes}
      ref={ref}
      type={type ?? "button"}
      {...rest}
    >
      {faceLabel(variant, children)}
    </button>
  );
}
