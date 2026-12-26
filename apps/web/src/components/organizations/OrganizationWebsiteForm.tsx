"use client";

import { productLimits } from "@huglead/shared/constants";
import { Input, LabeledField } from "@huglead/ui";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { useIsUpdatingOrganization } from "../../hooks/useUpdateOrganization";
import { useUpdateProduct } from "../../hooks/useUpdateProduct";
import { getErrorMessage } from "../../lib/api-response";
import { onboardingRefusalOf, websiteIssueHelp } from "../../lib/website-issue";
import { FormSubmitRow } from "../forms/FormSubmitRow";

const WEBSITE_ID = "organization-website";
const WEBSITE_ERROR_ID = "organization-website-error";

interface OrganizationWebsiteFormProps {
  organizationId: string;
  website: string;
}

export function OrganizationWebsiteForm({
  organizationId,
  website: savedWebsite,
}: Readonly<OrganizationWebsiteFormProps>) {
  const updateProduct = useUpdateProduct();
  const isLocked = useIsUpdatingOrganization() || updateProduct.isPending;
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? savedWebsite;
  const website = text.trim();
  const isChanged = website !== savedWebsite;
  const refusal = onboardingRefusalOf(updateProduct.error);
  const error = refusal === null ? undefined : websiteIssueHelp[refusal].message;

  useUnsavedChanges(isChanged);

  const handleChange = (value: string) => {
    setTyped(value === savedWebsite ? null : value);
    updateProduct.reset();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      await updateProduct.mutateAsync({
        changes: { website: website === "" ? null : website },
        organizationId,
      });
      setTyped(null);
      toast.success("Website updated");
    } catch (err) {
      if (onboardingRefusalOf(err) === null) {
        toast.error(getErrorMessage(err, "Couldn't save the website"));
      }
    }
  };

  return (
    <form className="flex flex-col gap-4" noValidate onSubmit={(event) => void handleSubmit(event)}>
      <LabeledField error={error} errorId={WEBSITE_ERROR_ID} htmlFor={WEBSITE_ID} label="Website">
        <Input
          aria-describedby={error === undefined ? undefined : WEBSITE_ERROR_ID}
          autoCapitalize="none"
          autoComplete="url"
          id={WEBSITE_ID}
          inputMode="url"
          maxLength={productLimits.website.MAX_LENGTH}
          onChange={(event) => handleChange(event.target.value)}
          placeholder="yourcompany.com"
          readOnly={isLocked}
          spellCheck={false}
          type="text"
          value={text}
        />
      </LabeledField>

      <FormSubmitRow
        disabled={isLocked || !isChanged}
        invalid={false}
        label="Save"
        pendingLabel="Saving…"
        submitting={updateProduct.isPending}
      />
    </form>
  );
}
