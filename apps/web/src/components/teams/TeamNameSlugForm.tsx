"use client";

import { routes } from "@automark/shared/constants";
import { teamNameSchema, teamSlugSchema, type UpdateTeamBody } from "@automark/shared/validators";
import { Field, Input, Label } from "@automark/ui";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";
import {
  isSlugRejected,
  normalizeSlug,
  useSlugAvailability,
} from "../../hooks/useSlugAvailability";
import { useUpdateTeam } from "../../hooks/useUpdateTeam";
import { getErrorMessage } from "../../lib/api-response";
import { FormSubmitRow } from "../forms/FormSubmitRow";
import { LabeledNameField } from "../forms/LabeledNameField";
import { SlugAvailabilityHint } from "./SlugAvailabilityHint";

const TeamNameSlugFormSchema = z.object({ name: teamNameSchema, slug: teamSlugSchema });

type TeamNameSlugValues = z.infer<typeof TeamNameSlugFormSchema>;

interface TeamNameSlugFormProps {
  initialName: string;
  initialSlug: string;
  teamId: string;
}

function changedFields(
  values: TeamNameSlugValues,
  initialName: string,
  initialSlug: string,
): UpdateTeamBody {
  return {
    ...(values.name === initialName ? {} : { name: values.name }),
    ...(values.slug === initialSlug ? {} : { slug: values.slug }),
  };
}

export function TeamNameSlugForm({
  initialName,
  initialSlug,
  teamId,
}: Readonly<TeamNameSlugFormProps>) {
  const router = useRouter();
  const updateTeam = useUpdateTeam();

  const form = useForm({
    defaultValues: { name: initialName, slug: initialSlug },
    mode: "onChange",
    resolver: zodResolver(TeamNameSlugFormSchema),
  });

  const { getValues, resetField } = form;
  const nameDirty = form.formState.dirtyFields.name === true;

  useEffect(() => {
    if (!nameDirty || getValues("name") === initialName) {
      resetField("name", { defaultValue: initialName });
    }
  }, [getValues, initialName, nameDirty, resetField]);

  const name = useWatch({ control: form.control, name: "name" });
  const slug = useWatch({ control: form.control, name: "slug" });
  const nameChanged = name.trim() !== initialName;
  const normalizedSlug = normalizeSlug(slug);
  const slugChanged = normalizedSlug !== initialSlug;
  const slugStatus = useSlugAvailability({ enabled: slugChanged, excludeTeamId: teamId, slug });
  const slugReady = !slugChanged || slugStatus.state === "available";
  const slugInvalid = slugChanged && isSlugRejected(slugStatus);

  const onSubmit = form.handleSubmit(async (values) => {
    const update = changedFields(values, initialName, initialSlug);

    try {
      const team = await updateTeam.mutateAsync({ teamId, update });
      toast.success("Team updated");

      if (team.slug !== initialSlug) {
        router.replace(routes.teamSettings(team.slug));
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update the team"));
    }
  });

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <LabeledNameField
        autoComplete="off"
        error={form.formState.errors.name?.message}
        label="Team name"
        registration={form.register("name")}
      />

      <Field invalid={slugInvalid}>
        <Label>Slug</Label>
        <Input autoComplete="off" className="font-mono" type="text" {...form.register("slug")} />
        {slugChanged ? <SlugAvailabilityHint slug={normalizedSlug} status={slugStatus} /> : null}
      </Field>

      <FormSubmitRow
        disabled={updateTeam.isPending || !(nameChanged || slugChanged) || !slugReady}
        invalid={!form.formState.isValid}
        label="Save"
        pendingLabel="Saving…"
        submitting={updateTeam.isPending}
      />
    </form>
  );
}
