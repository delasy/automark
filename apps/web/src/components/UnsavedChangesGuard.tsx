"use client";

import { Modal, Presence, Text } from "@huglead/ui";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef } from "react";
import { useStore } from "zustand";
import { useIsAskingToLeave } from "../hooks/useUnsavedChanges";
import {
  guardClosing,
  guardLeaving,
  hasUnfinishedSaves,
  hasUnsavedChanges,
  leavePage,
  stayOnPage,
  unsavedChangesStore,
} from "../lib/unsaved-changes";
import { DialogActions, DialogBody, DialogHeader } from "./DialogLayout";
import { DIALOG_WIDTH } from "./dialog-width";

export function UnsavedChangesGuard() {
  const router = useRouter();
  const isGuarding = useStore(unsavedChangesStore, hasUnsavedChanges);
  const isSaving = useStore(unsavedChangesStore, hasUnfinishedSaves);
  const isAsking = useIsAskingToLeave();

  useEffect(() => (isSaving ? guardClosing() : undefined), [isSaving]);

  useEffect(
    () => (isGuarding ? guardLeaving((href) => router.push(href)) : undefined),
    [isGuarding, router],
  );

  return <Presence>{isAsking ? <UnsavedChangesDialog /> : null}</Presence>;
}

function UnsavedChangesDialog() {
  const titleId = useId();
  const stayRef = useRef<HTMLButtonElement>(null);

  useEffect(() => stayRef.current?.focus(), []);

  return (
    <Modal labelledBy={titleId} onClose={stayOnPage} width={DIALOG_WIDTH}>
      <DialogHeader onClose={stayOnPage} title="Leave without saving?" titleId={titleId} />
      <DialogBody className="pt-1.25">
        <Text className="text-fg-muted">Your changes on this page will be lost.</Text>
      </DialogBody>
      <DialogActions
        cancelLabel="Leave"
        confirmRef={stayRef}
        onCancel={leavePage}
        onConfirm={stayOnPage}
      >
        Stay
      </DialogActions>
    </Modal>
  );
}
