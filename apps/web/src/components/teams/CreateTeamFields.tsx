"use client";

import { ErrorMessage, Field, Input, MonoLabel } from "@automark/ui";
import { useController } from "react-hook-form";
import { isSlugRejected, normalizeSlug } from "../../hooks/useSlugAvailability";
import type { TeamDetailsFormController } from "../../hooks/useTeamDetailsForm";
import { SlugAvailabilityHint } from "./SlugAvailabilityHint";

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
      <Field invalid={nameError !== undefined}>
        <MonoLabel as="label" className="text-xs text-fg-muted uppercase" htmlFor="team-name">
          Team name
        </MonoLabel>
        <Input
          autoComplete="off"
          autoFocus
          id="team-name"
          onChange={(event) => handleNameChange(event.target.value)}
          placeholder="Automark"
          value={nameField.value}
        />
        {nameError !== undefined ? <ErrorMessage match>{nameError.message}</ErrorMessage> : null}
      </Field>

      <Field invalid={slugInvalid}>
        <MonoLabel as="label" className="text-xs text-fg-muted uppercase" htmlFor="team-slug">
          Slug
        </MonoLabel>
        <Input
          autoComplete="off"
          className="font-mono"
          id="team-slug"
          onChange={(event) => handleSlugChange(event.target.value)}
          placeholder="automark"
          value={slugField.value}
        />
        <SlugAvailabilityHint slug={normalizeSlug(slugField.value)} status={slugStatus} />
      </Field>
    </>
  );
}
