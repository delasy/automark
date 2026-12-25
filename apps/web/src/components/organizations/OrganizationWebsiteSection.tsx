"use client";

import { routes } from "@huglead/shared/constants";
import type { OrganizationDto } from "@huglead/shared/dtos";
import { Link, Text } from "@huglead/ui";
import { useOrganizationProduct } from "../../hooks/useOrganizationProduct";
import { AccountSection } from "../account/AccountSection";
import { LoadErrorRetry } from "../LoadErrorRetry";
import { OrganizationWebsiteForm } from "./OrganizationWebsiteForm";
import { OrganizationWebsiteSkeleton } from "./OrganizationWebsiteSkeleton";

interface OrganizationWebsiteSectionProps {
  canManage: boolean;
  organization: Pick<OrganizationDto, "id" | "slug">;
}

export function OrganizationWebsiteSection({
  canManage,
  organization: { id: organizationId, slug },
}: Readonly<OrganizationWebsiteSectionProps>) {
  const { data: product, isPending, refetch } = useOrganizationProduct(organizationId);

  if (product === null) {
    return null;
  }

  return (
    <AccountSection
      description={
        canManage ? (
          <>
            Your <Link href={routes.organizationProfile(slug)}>company profile</Link> is written
            from it. After a change, have it written again.
          </>
        ) : undefined
      }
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
