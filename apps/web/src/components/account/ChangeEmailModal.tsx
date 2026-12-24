"use client";

import { Button, ErrorMessage, Field, Heading, Input, Label, Modal, Text } from "@huglead/ui";
import { useId, useState } from "react";
import { useAfterDone } from "../../hooks/useAfterDone";
import { useChangeEmail } from "../../hooks/useChangeEmail";
import { failedLabel } from "../../lib/async-labels";
import { AuthBadgeIcon } from "../auth/AuthBadgeIcon";
import { DIALOG_WIDTH, DIALOG_WIDTH_WIDE } from "../dialog-width";
import { DialogActions, DialogBody, DialogFooter, DialogHeader } from "../DialogLayout";

interface ChangeEmailModalProps {
  currentEmail: string;
  onClose: () => void;
}

export function ChangeEmailModal({ currentEmail, onClose }: Readonly<ChangeEmailModalProps>) {
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [showStep, setShowStep] = useState(false);
  const titleId = useId();

  const { afterDone } = useAfterDone(() => setShowStep(true));

  const { form, isSubmitting, onSubmit, status } = useChangeEmail({
    currentEmail,
    onSent: (newEmail) => {
      setPendingEmail(newEmail);
      afterDone();
    },
  });

  const newEmailError = form.formState.errors.newEmail?.message;
  const sent = showStep && pendingEmail !== null;

  const header = (
    <DialogHeader
      closeDisabled={isSubmitting}
      description={
        sent ? undefined : (
          <>
            We&apos;ll email an approval link to{" "}
            <span className="font-medium wrap-anywhere text-fg">{currentEmail}</span> first, then a
            link to the new address. Your current address keeps working until you finish.
          </>
        )
      }
      level={5}
      onClose={onClose}
      title="Change email"
      titleId={titleId}
    />
  );

  return (
    <Modal labelledBy={titleId} onClose={onClose} width={sent ? DIALOG_WIDTH : DIALOG_WIDTH_WIDE}>
      {sent ? (
        <>
          {header}
          <DialogBody>
            <div className="flex flex-col items-center pt-1 pb-1.5 text-center">
              <AuthBadgeIcon className="mb-4" kind="mail-open" />
              <Heading className="text-heading-19" level={5}>
                Check your inbox
              </Heading>
              <Text className="mt-1.5 text-row/5.25 text-pretty text-fg-muted">
                Approve the link we sent to{" "}
                <span className="font-medium wrap-anywhere text-fg">{currentEmail}</span>, then open
                the one we send to{" "}
                <span className="font-medium wrap-anywhere text-fg">{pendingEmail}</span>.
              </Text>
            </div>
          </DialogBody>

          <DialogFooter>
            <Button className="max-sm:w-full" onClick={onClose} size="dialog">
              Done
            </Button>
          </DialogFooter>
        </>
      ) : (
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void onSubmit(event)}>
          {header}
          <DialogBody>
            <Field invalid={newEmailError !== undefined}>
              <Label>New email address</Label>
              <Input
                autoComplete="email"
                autoFocus
                placeholder="you@example.com"
                type="email"
                {...form.register("newEmail")}
              />
              {newEmailError !== undefined ? (
                <ErrorMessage match>{newEmailError}</ErrorMessage>
              ) : null}
            </Field>
          </DialogBody>

          <DialogActions
            cancelDisabled={isSubmitting}
            disabled={isSubmitting || !form.formState.isValid}
            doneLabel="Sent"
            failedLabel={failedLabel("send")}
            onCancel={onClose}
            status={status}
            type="submit"
          >
            {isSubmitting ? "Sending…" : "Send approval link"}
          </DialogActions>
        </form>
      )}
    </Modal>
  );
}
