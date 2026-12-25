"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { routes } from "@huglead/shared/constants";
import {
  organizationNameSchema,
  organizationSlugSchema,
  type UpdateOrganizationBody,
} from "@huglead/shared/validators";
import { Field, Input, Label } from "@huglead/ui";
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
import { useHasSeveralUnsavedForms, useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { useUpdateOrganization } from "../../hooks/useUpdateOrganization";
import { getErrorMessage } from "../../lib/api-response";
import { FormSubmitRow } from "../forms/FormSubmitRow";
import { LabeledNameField } from "../forms/LabeledNameField";
import { Note } from "../Note";
import { SlugAvailabilityHint } from "./SlugAvailabilityHint";

const SLUG_WARNING =
  "Every page of this organization gets a new address. Old links stop working, also in emails already sent, and another organization can take the old address.";

const WEBSITE_FIRST =
  "Save your website below or change it back first. Saving the new slug would lose it.";

const OrganizationNameSlugFormSchema = z.object({
  name: organizationNameSchema,
  slug: organizationSlugSchema,
});

type OrganizationNameSlugValues = z.infer<typeof OrganizationNameSlugFormSchema>;

interface OrganizationNameSlugFormProps {
  initialName: string;
  initialSlug: string;
  organizationId: string;
}

function changedFields(
  values: OrganizationNameSlugValues,
  initialName: string,
  initialSlug: string,
): UpdateOrganizationBody {
  return {
    ...(values.name === initialName ? {} : { name: values.name }),
    ...(values.slug === initialSlug ? {} : { slug: values.slug }),
  };
}

export function OrganizationNameSlugForm({
  initialName,
  initialSlug,
  organizationId,
}: Readonly<OrganizationNameSlugFormProps>) {
  const router = useRouter();
  const updateOrganization = useUpdateOrganization();

  const form = useForm({
    defaultValues: { name: initialName, slug: initialSlug },
    mode: "onChange",
    resolver: zodResolver(OrganizationNameSlugFormSchema),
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
  const slugStatus = useSlugAvailability({
    enabled: slugChanged,
    excludeOrganizationId: organizationId,
    slug,
  });
  const slugReady = !slugChanged || slugStatus.state === "available";
  const slugInvalid = slugChanged && isSlugRejected(slugStatus);
  const isMoving = updateOrganization.isSuccess && updateOrganization.data.slug !== initialSlug;
  const isSaving = updateOrganization.isPending || isMoving;

  const wouldLoseWebsite = useHasSeveralUnsavedForms() && slugChanged;

  useUnsavedChanges(!isMoving && (nameChanged || slugChanged));

  const onSubmit = form.handleSubmit(async (values) => {
    const update = changedFields(values, initialName, initialSlug);

    try {
      const organization = await updateOrganization.mutateAsync({ organizationId, update });
      toast.success("Organization updated");

      if (organization.slug !== initialSlug) {
        router.replace(routes.organizationSettings(organization.slug));
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update the organization"));
    }
  });

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <LabeledNameField
        autoComplete="off"
        error={form.formState.errors.name?.message}
        label="Organization name"
        registration={form.register("name")}
      />

      <Field invalid={slugInvalid}>
        <Label>Slug</Label>
        <Input autoComplete="off" type="text" {...form.register("slug")} />
        {slugChanged ? <SlugAvailabilityHint slug={normalizedSlug} status={slugStatus} /> : null}
      </Field>

      {slugChanged ? (
        <Note role="alert" tone="warning">
          {wouldLoseWebsite ? WEBSITE_FIRST : SLUG_WARNING}
        </Note>
      ) : null}

      <FormSubmitRow
        disabled={isSaving || wouldLoseWebsite || !(nameChanged || slugChanged) || !slugReady}
        invalid={!form.formState.isValid}
        label="Save"
        pendingLabel="Saving…"
        submitting={isSaving}
      />
    </form>
  );
}
