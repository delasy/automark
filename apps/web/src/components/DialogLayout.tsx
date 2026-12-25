"use client";

import type { ButtonProps, ButtonStatus } from "@huglead/ui";
import { ActionHint, Button, CloseButton, cn, Heading, Text } from "@huglead/ui";
import type { ReactNode, Ref } from "react";

interface DialogHeaderProps {
  closeDisabled?: boolean;
  description?: ReactNode;
  level?: 4 | 5;
  onClose: () => void;
  title: ReactNode;
  titleId: string;
}

export function DialogHeader({
  closeDisabled = false,
  description,
  level = 4,
  onClose,
  title,
  titleId,
}: Readonly<DialogHeaderProps>) {
  return (
    <header className="flex shrink-0 items-start gap-3 px-5 pt-5 sm:px-6 sm:pt-5.5">
      <div className="flex min-w-0 flex-1 flex-col gap-1.25">
        <Heading className="text-lg/6" id={titleId} level={level}>
          {title}
        </Heading>
        {description === undefined ? null : <Text className="text-fg-muted">{description}</Text>}
      </div>

      <CloseButton className="-mt-0.5 -mr-1.5" disabled={closeDisabled} onClick={onClose} />
    </header>
  );
}

interface DialogBodyProps {
  children: ReactNode;
  className?: string;
}

export function DialogBody({ children, className }: Readonly<DialogBodyProps>) {
  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pt-4.5 pb-5 sm:px-6 sm:pb-5.5",
        className,
      )}
    >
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
        "flex shrink-0 items-center justify-end gap-2",
        "max-sm:grid max-sm:auto-cols-[minmax(min-content,1fr)] max-sm:grid-flow-col",
        "border-t border-border bg-bg-dialog-footer px-5 py-3.5 sm:px-6",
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
  confirmRef?: Ref<HTMLButtonElement>;
  disabled?: boolean;
  doneLabel?: ReactNode;
  failedLabel?: ReactNode;
  hint?: string | null;
  onCancel: () => void;
  onConfirm?: () => void;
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
  confirmRef,
  disabled,
  doneLabel,
  failedLabel,
  hint,
  onCancel,
  onConfirm,
  softDisabled,
  status = "idle",
  type = "button",
}: Readonly<DialogActionsProps>) {
  const activeHint = status === "success" ? null : hint;

  return (
    <DialogFooter>
      <Button
        className="max-sm:w-full"
        color="neutral"
        disabled={cancelDisabled}
        onClick={onCancel}
        size="dialog"
        type="button"
        variant="outline"
      >
        {cancelLabel}
      </Button>
      <ActionHint hint={activeHint}>
        <Button
          autoFocus={autoFocus}
          className="max-sm:w-full"
          color={color}
          disabled={disabled === true || activeHint != null}
          doneLabel={doneLabel}
          failedLabel={failedLabel}
          holdDone
          onClick={onConfirm}
          ref={confirmRef}
          size="dialog"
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
