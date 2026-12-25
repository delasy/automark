"use client";

import type { MessageMode, MessageStyleDto } from "@huglead/shared/dtos";
import { RadioCards, type RadioCardOption } from "@huglead/ui";
import { Controller } from "react-hook-form";
import { useMessageStyleForm } from "../../../hooks/useMessageStyleForm";
import { styleSaveHint } from "../../../lib/message-style";
import { AccountSection } from "../../account/AccountSection";
import { ProductSettingsForm } from "../product/ProductSettingsForm";
import type { ProductSection } from "../product/ProductSettingsPage";
import { TemplateSection } from "./TemplateSection";

const MODES: readonly (RadioCardOption & { value: MessageMode })[] = [
  {
    description: "Huglead writes each message from what the lead said or did",
    label: "AI-powered icebreaker",
    value: "ai",
  },
  {
    description: "Every lead gets your words, with their details filled in",
    label: "My own template",
    value: "template",
  },
];

interface MessageStyleFormProps extends Omit<ProductSection, "product"> {
  style: MessageStyleDto;
}

export function MessageStyleForm({
  canManage,
  isLapsed,
  organizationId,
  style,
}: Readonly<MessageStyleFormProps>) {
  const { control, isChanged, isSaving, mode, save } = useMessageStyleForm(organizationId, style);

  return (
    <ProductSettingsForm
      canManage={canManage}
      hint={isChanged && !isLapsed ? styleSaveHint(style, mode) : null}
      isChanged={isChanged}
      isSaving={isSaving}
      onSave={save}
    >
      <AccountSection
        description="One choice for every lead in this organization."
        title="How messages are written"
      >
        <Controller
          control={control}
          name="mode"
          render={({ field }) => (
            <RadioCards
              label="First message"
              onValueChange={field.onChange}
              options={MODES}
              value={field.value}
            />
          )}
        />
      </AccountSection>

      {mode === "template" ? (
        <TemplateSection
          canManage={canManage}
          control={control}
          isLapsed={isLapsed}
          organizationId={organizationId}
          style={style}
        />
      ) : null}
    </ProductSettingsForm>
  );
}
