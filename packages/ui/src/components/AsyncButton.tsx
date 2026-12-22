"use client";

import { CheckIcon, ExclamationCircleIcon } from "@heroicons/react/24/outline";
import {
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useSwap } from "../hooks/useSwap.js";
import { assignRef } from "../ref.js";
import { cn } from "../utils.js";
import { trimToCap } from "./cap-trim.js";

export type ButtonStatus = "idle" | "pending" | "success" | "error";

type Face = ButtonStatus;

interface FaceState {
  face: Face;
  status: ButtonStatus;
}

interface AsyncButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  buttonRef: Ref<HTMLButtonElement> | undefined;
  children?: ReactNode;
  doneLabel: ReactNode;
  failedLabel: ReactNode;
  holdDone: boolean;
  iconClassName: string;
  status: ButtonStatus;
}

const HOLD_MS = 1500;
const FACE_OUT_MS = 130;

const faceClassName = cn("inline-flex items-center justify-center gap-[inherit]");

function faceContent(face: Face, props: Readonly<AsyncButtonProps>): ReactNode {
  switch (face) {
    case "pending":
      return (
        <>
          <span
            aria-hidden="true"
            className={cn(
              "inline-block size-3.5 shrink-0 animate-spinner-in rounded-full",
              "border-2 border-current border-r-transparent",
            )}
          />
          {trimToCap(props.children)}
        </>
      );
    case "success":
      return (
        <>
          <CheckIcon aria-hidden="true" className={cn("shrink-0", props.iconClassName)} />
          {trimToCap(props.doneLabel)}
        </>
      );
    case "error":
      return (
        <>
          <ExclamationCircleIcon
            aria-hidden="true"
            className={cn("shrink-0", props.iconClassName)}
          />
          {trimToCap(props.failedLabel)}
        </>
      );
    case "idle":
      return trimToCap(props.children);
  }
}

export function AsyncButton(props: Readonly<AsyncButtonProps>) {
  const {
    "aria-disabled": ariaDisabled,
    buttonRef,
    children: _children,
    className,
    disabled,
    doneLabel: _doneLabel,
    failedLabel: _failedLabel,
    holdDone,
    iconClassName: _iconClassName,
    onClick,
    status,
    ...rest
  } = props;
  const [state, setState] = useState<FaceState>(() => ({
    face: status === "pending" ? "pending" : "idle",
    status,
  }));
  const nodeRef = useRef<HTMLButtonElement | null>(null);

  if (status !== state.status) {
    setState({ face: status, status });
  }

  const { face } = state;
  const heldDone = holdDone && face === "success";
  const content = faceContent(face, props);
  const swap = useSwap(nodeRef, face, content, FACE_OUT_MS);

  useEffect(() => {
    if (face !== "error" && (face !== "success" || holdDone)) {
      return;
    }

    const timer = setTimeout(() => setState((current) => ({ ...current, face: "idle" })), HOLD_MS);
    return () => clearTimeout(timer);
  }, [face, holdDone]);

  const setRef = useCallback(
    (node: HTMLButtonElement | null) => {
      nodeRef.current = node;
      assignRef(buttonRef, node);
    },
    [buttonRef],
  );

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (heldDone) {
      event.preventDefault();
      return;
    }

    onClick?.(event);
  };

  return (
    <button
      {...rest}
      aria-busy={face === "pending" || undefined}
      aria-disabled={heldDone || ariaDisabled}
      className={cn(
        className,
        face === "success"
          ? cn(
              "bg-accent-tint text-accent-ink inset-ring inset-ring-accent-line",
              "hover:bg-accent-tint hover:text-accent-ink",
              heldDone ? "cursor-default aria-disabled:opacity-100" : "",
            )
          : "",
      )}
      disabled={disabled === true || face === "pending"}
      onClick={handleClick}
      ref={setRef}
    >
      {swap.previous === null ? null : (
        <span
          aria-hidden="true"
          className={cn(
            faceClassName,
            "animate-face-out pointer-events-none absolute inset-0 motion-reduce:hidden",
          )}
          key={`exit-${swap.key}`}
        >
          {swap.previous.content}
        </span>
      )}
      <span className={cn(faceClassName, swap.key === 0 ? "" : "animate-face-in")} key={swap.key}>
        {content}
      </span>
    </button>
  );
}
