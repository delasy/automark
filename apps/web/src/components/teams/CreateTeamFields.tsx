"use client";

import { Field, Input, Label, LabeledField } from "@huglead/ui";
import { useController } from "react-hook-form";
import { isSlugRejected, normalizeSlug } from "../../hooks/useSlugAvailability";
import type { TeamDetailsFormController } from "../../hooks/useTeamDetailsForm";
import { SlugAvailabilityHint } from "./SlugAvailabilityHint";

const NAME_ID = "team-name";
const SLUG_ID = "team-slug";

interface CreateTeamFieldsProps {
  controller: TeamDetailsFormController;
}

export function CreateTeamFields({ controller }: Readonly<CreateTeamFieldsProps>) {
  const { form, handleNameChange, handleSlugChange, slugStatus } = controller;

  const {
    field: nameField,
    fieldState: { error: nameError },
  } = useController({ control: form.control, name: "name" });

  const { field: slugField } = useController({ control: form.control, name: "slug" });
  const slugInvalid = isSlugRejected(slugStatus);

  return (
    <>
      <LabeledField error={nameError?.message} htmlFor={NAME_ID} label="Team name">
        <Input
          autoComplete="off"
          autoFocus
          id={NAME_ID}
          onChange={(event) => handleNameChange(event.target.value)}
          placeholder="Huglead"
          size="lg"
          value={nameField.value}
        />
      </LabeledField>

      <Field invalid={slugInvalid}>
        <Label htmlFor={SLUG_ID}>Slug</Label>
        <Input
          autoComplete="off"
          id={SLUG_ID}
          onChange={(event) => handleSlugChange(event.target.value)}
          placeholder="huglead"
          size="lg"
          value={slugField.value}
        />
        <SlugAvailabilityHint slug={normalizeSlug(slugField.value)} status={slugStatus} />
      </Field>
    </>
  );
}
