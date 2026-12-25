"use client";

import { Text } from "@huglead/ui";
import { useOrganizationProduct } from "../../hooks/useOrganizationProduct";
import { AccountSection } from "../account/AccountSection";
import { LoadErrorRetry } from "../LoadErrorRetry";
import { OrganizationWebsiteForm } from "./OrganizationWebsiteForm";
import { OrganizationWebsiteSkeleton } from "./OrganizationWebsiteSkeleton";

interface OrganizationWebsiteSectionProps {
  canManage: boolean;
  organizationId: string;
}

export function OrganizationWebsiteSection({
  canManage,
  organizationId,
}: Readonly<OrganizationWebsiteSectionProps>) {
  const { data: product, isPending, refetch } = useOrganizationProduct(organizationId);

  if (product === null) {
    return null;
  }

  return (
    <AccountSection
      description={canManage ? "What your company profile is written from." : undefined}
      title="Website"
    >
      {isPending ? <OrganizationWebsiteSkeleton canManage={canManage} /> : null}

      {!isPending && product === undefined ? (
        <LoadErrorRetry message="We couldn't load the website." onRetry={() => void refetch()} />
      ) : null}

      {product === undefined ? null : canManage ? (
        <OrganizationWebsiteForm organizationId={organizationId} website={product.website ?? ""} />
      ) : (
        <Text className="text-row/5 wrap-anywhere">{product.website ?? "No website"}</Text>
      )}
    </AccountSection>
  );
}
