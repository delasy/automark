"use client";

import type { ButtonStatus } from "@automark/ui";
import { cn, Modal, Switch, Text } from "@automark/ui";
import { useId, useState } from "react";
import { useAfterDone } from "../../hooks/useAfterDone";
import type { ConsentCategory, ConsentChoices } from "../../lib/consent";
import { DialogActions, DialogBody, DialogHeader } from "../DialogLayout";
import { DIALOG_WIDTH } from "../dialog-width";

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
    <Modal labelledBy={titleId} onClose={onClose} width={DIALOG_WIDTH}>
      <DialogBody>
        <DialogHeader
          description="Choose which cookie categories we may use. Essential cookies are always on."
          title="Cookie preferences"
          titleId={titleId}
        />

        <div className="flex flex-col">
          {CATEGORY_ROWS.map((row, index) => {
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
                withDivider={index > 0}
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
  withDivider: boolean;
}

function ConsentCategoryRow({
  checked,
  locked,
  onCheckedChange,
  row,
  withDivider,
}: Readonly<ConsentCategoryRowProps>) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 py-3",
        withDivider && "border-t border-dialog-line",
      )}
    >
      <div className="flex flex-col gap-1">
        <span className="flex items-center gap-2">
          <span className="font-mono text-xs tracking-label text-fg uppercase">{row.label}</span>
          {locked ? <span className="font-mono text-xs text-fg-muted">Always on</span> : null}
        </span>

        <Text className="text-xs text-fg-muted">{row.description}</Text>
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
