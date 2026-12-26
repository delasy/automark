"use client";

import { Fieldset, Text } from "@huglead/ui";
import type { ReactNode, SyntheticEvent } from "react";
import { SectionPanel } from "../../account/SectionPanel";
import { FormSubmitRow } from "../../forms/FormSubmitRow";

interface ProductSettingsFieldsProps {
  canManage: boolean;
  children: ReactNode;
  isLocked?: boolean;
}

// The form without a Save row, for fields that save by themselves.
export function ProductSettingsFields({
  canManage,
  children,
  isLocked = false,
}: Readonly<ProductSettingsFieldsProps>) {
  return (
    <Fieldset className="contents" disabled={!canManage || isLocked}>
      <SectionPanel>{children}</SectionPanel>
    </Fieldset>
  );
}

interface ProductSettingsFormProps extends ProductSettingsFieldsProps {
  hint?: ReactNode;
  isChanged: boolean;
  isSaving: boolean;
  onSave: (event: SyntheticEvent) => Promise<void>;
}

export function ProductSettingsForm({
  canManage,
  children,
  hint = null,
  isChanged,
  isLocked,
  isSaving,
  onSave,
}: Readonly<ProductSettingsFormProps>) {
  return (
    <form noValidate onSubmit={onSave}>
      <ProductSettingsFields canManage={canManage} isLocked={isLocked}>
        {children}

        {canManage ? (
          <div className="flex flex-col gap-3 border-t border-border p-4.5 sm:px-7 sm:py-5 @min-[54rem]:pl-92">
            <FormSubmitRow
              disabled={isSaving || !isChanged}
              invalid={false}
              label="Save"
              pendingLabel="Saving…"
              submitting={isSaving}
            />
            {hint === null ? null : (
              <Text as="div" className="max-w-140 text-dense/4.5 text-fg-muted">
                {hint}
              </Text>
            )}
          </div>
        ) : null}
      </ProductSettingsFields>
    </form>
  );
}
