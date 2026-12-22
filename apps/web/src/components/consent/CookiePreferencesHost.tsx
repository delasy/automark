"use client";

import { Presence } from "@automark/ui";
import type { ConsentChoices } from "../../lib/consent";
import { CookiePreferencesModal } from "./CookiePreferencesModal";

interface CookiePreferencesHostProps {
  initialChoices: ConsentChoices;
  onClose: () => void;
  onSave: (choices: ConsentChoices) => void;
  open: boolean;
}

export function CookiePreferencesHost({
  initialChoices,
  onClose,
  onSave,
  open,
}: Readonly<CookiePreferencesHostProps>) {
  return (
    <Presence>
      {open ? (
        <CookiePreferencesModal initialChoices={initialChoices} onClose={onClose} onSave={onSave} />
      ) : null}
    </Presence>
  );
}
