"use client";

import type { ButtonProps, ButtonStatus } from "@automark/ui";
import { ActionHint, Button, cn, Heading, Text } from "@automark/ui";
import type { ReactNode } from "react";

interface DialogHeaderProps {
  children?: ReactNode;
  description?: ReactNode;
  level?: 4 | 5;
  title: ReactNode;
  titleId: string;
}

export function DialogHeader({
  children,
  description,
  level = 4,
  title,
  titleId,
}: Readonly<DialogHeaderProps>) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1.5">
        <Heading className="text-base/5 tracking-snug" id={titleId} level={level}>
          {title}
        </Heading>
        {description === undefined ? null : <Text className="text-fg-muted">{description}</Text>}
      </div>

      {children}
    </div>
  );
}

interface DialogTopProps {
  children: ReactNode;
}

export function DialogTop({ children }: Readonly<DialogTopProps>) {
  return (
    <header className="shrink-0 border-b border-dialog-line pt-5 pr-4 pb-4 pl-5">{children}</header>
  );
}

interface DialogBodyProps {
  children: ReactNode;
  className?: string;
}

export function DialogBody({ children, className }: Readonly<DialogBodyProps>) {
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5", className)}>
      {children}
    </div>
  );
}

interface DialogFooterProps {
  children: ReactNode;
}

export function DialogFooter({ children }: Readonly<DialogFooterProps>) {
  return (
    <div
      className={cn(
        "flex shrink-0 flex-wrap items-center justify-end gap-2",
        "border-t border-dialog-line bg-bg-dialog-footer px-5 py-3",
      )}
    >
      {children}
    </div>
  );
}

interface DialogActionsProps {
  autoFocus?: boolean;
  cancelDisabled?: boolean;
  cancelLabel?: string;
  children: ReactNode;
  color?: ButtonProps["color"];
  disabled?: boolean;
  doneLabel?: ReactNode;
  failedLabel?: ReactNode;
  hint?: string | null;
  onCancel: () => void;
  onConfirm?: () => void;
  size?: ButtonProps["size"];
  softDisabled?: boolean;
  status?: ButtonStatus;
  type?: "button" | "submit";
}

export function DialogActions({
  autoFocus,
  cancelDisabled,
  cancelLabel = "Cancel",
  children,
  color,
  disabled,
  doneLabel,
  failedLabel,
  hint,
  onCancel,
  onConfirm,
  size,
  softDisabled,
  status = "idle",
  type = "button",
}: Readonly<DialogActionsProps>) {
  const activeHint = status === "success" ? null : hint;

  return (
    <DialogFooter>
      <Button
        color="neutral"
        disabled={cancelDisabled}
        onClick={onCancel}
        size={size}
        type="button"
        variant="outline"
      >
        {cancelLabel}
      </Button>
      <ActionHint hint={activeHint}>
        <Button
          autoFocus={autoFocus}
          color={color}
          disabled={disabled === true || activeHint != null}
          doneLabel={doneLabel}
          failedLabel={failedLabel}
          holdDone
          onClick={onConfirm}
          size={size}
          softDisabled={softDisabled}
          status={status}
          type={type}
        >
          {children}
        </Button>
      </ActionHint>
    </DialogFooter>
  );
}
