"use client";

import { useOrganizationProduct } from "../../hooks/useOrganizationProduct";
import { useCanSwitchOrganizations } from "../../hooks/useOrganizations";
import { connectPrompt } from "../../lib/connect-prompt";
import { useActiveOrganization } from "../../providers/ActiveOrganizationProvider";
import { CopyField } from "../CopyField";

export function OrganizationPrompt() {
  const { id, name, onboardingRequired } = useActiveOrganization();
  const canSwitch = useCanSwitchOrganizations();
  const { data: product, isLoading } = useOrganizationProduct(id, { enabled: onboardingRequired });

  if (isLoading) {
    return <span aria-hidden="true" className="skeleton block h-11 rounded-card" />;
  }

  return (
    <CopyField
      subject="prompt"
      text={connectPrompt({
        isOnlyOne: !canSwitch,
        name,
        onboardingRequired,
        website: product?.website ?? null,
      })}
      variant="secondary"
    />
  );
}
