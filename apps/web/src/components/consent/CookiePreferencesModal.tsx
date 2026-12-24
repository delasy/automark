"use client";

import type { ButtonStatus } from "@huglead/ui";
import { Chip, cn, Modal, Switch, Text } from "@huglead/ui";
import { useId, useState } from "react";
import { useAfterDone } from "../../hooks/useAfterDone";
import type { ConsentCategory, ConsentChoices } from "../../lib/consent";
import { DialogActions, DialogBody, DialogHeader } from "../DialogLayout";
import { DIALOG_WIDTH_WIDE } from "../dialog-width";

interface ConsentCategoryRowDefinition {
  category: ConsentCategory | null;
  description: string;
  label: string;
}

const CATEGORY_ROWS: readonly ConsentCategoryRowDefinition[] = [
  {
    category: null,
    description: "Sign-in, security, and bot protection. Required for the site to work.",
    label: "Essential",
  },
  {
    category: "analytics",
    description: "Helps us understand how the site and product are used.",
    label: "Analytics",
  },
  {
    category: "marketing",
    description: "Measures whether our campaigns actually work.",
    label: "Marketing",
  },
  {
    category: "preference",
    description: "Remembers settings and choices between visits.",
    label: "Preference",
  },
];

interface CookiePreferencesModalProps {
  initialChoices: ConsentChoices;
  onClose: () => void;
  onSave: (choices: ConsentChoices) => void;
}

export function CookiePreferencesModal({
  initialChoices,
  onClose,
  onSave,
}: Readonly<CookiePreferencesModalProps>) {
  const [choices, setChoices] = useState<ConsentChoices>(initialChoices);
  const [status, setStatus] = useState<ButtonStatus>("idle");
  const { afterDone } = useAfterDone(onClose);
  const titleId = useId();

  const handleSave = () => {
    onSave(choices);
    setStatus("success");
    afterDone("Preferences saved");
  };

  const handleToggle = (category: ConsentCategory, checked: boolean) => {
    setChoices((prev) => ({ ...prev, [category]: checked }));
  };

  return (
    <Modal labelledBy={titleId} onClose={onClose} width={DIALOG_WIDTH_WIDE}>
      <DialogHeader
        description="Choose which cookie categories we may use. Essential cookies are always on."
        onClose={onClose}
        title="Cookie preferences"
        titleId={titleId}
      />
      <DialogBody>
        <div className="flex flex-col">
          {CATEGORY_ROWS.map((row) => {
            const { category } = row;

            return (
              <ConsentCategoryRow
                checked={category === null ? true : choices[category]}
                key={row.label}
                locked={category === null}
                onCheckedChange={
                  category === null ? undefined : (checked) => handleToggle(category, checked)
                }
                row={row}
              />
            );
          })}
        </div>
      </DialogBody>

      <DialogActions doneLabel="Saved" onCancel={onClose} onConfirm={handleSave} status={status}>
        Save preferences
      </DialogActions>
    </Modal>
  );
}

interface ConsentCategoryRowProps {
  checked: boolean;
  locked: boolean;
  onCheckedChange: ((checked: boolean) => void) | undefined;
  row: ConsentCategoryRowDefinition;
}

function ConsentCategoryRow({
  checked,
  locked,
  onCheckedChange,
  row,
}: Readonly<ConsentCategoryRowProps>) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-5 border-t border-border py-4",
        "first:border-t-0 first:pt-0 last:pb-0",
      )}
    >
      <div className="flex flex-col gap-0.5">
        <span className="flex min-h-5.25 items-center gap-2">
          <span className="text-row/5.25 font-medium text-fg">{row.label}</span>
          {locked ? <Chip>Always on</Chip> : null}
        </span>

        <Text className="text-label/5 text-fg-muted">{row.description}</Text>
      </div>

      <Switch
        aria-label={`${row.label} cookies`}
        checked={checked}
        disabled={locked}
        onCheckedChange={onCheckedChange}
      />
    </div>
  );
}
