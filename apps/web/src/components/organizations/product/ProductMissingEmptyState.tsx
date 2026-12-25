import { BuildingStorefrontIcon } from "@heroicons/react/24/outline";
import { routes } from "@huglead/shared/constants";
import { Button } from "@huglead/ui";
import { EmptyState } from "../../EmptyState";

interface ProductMissingEmptyStateProps {
  organizationSlug: string;
}

export function ProductMissingEmptyState({
  organizationSlug,
}: Readonly<ProductMissingEmptyStateProps>) {
  return (
    <EmptyState
      action={<Button href={routes.organizationConnect(organizationSlug)}>Connect</Button>}
      body="Connect your assistant and tell it what you sell. You can change everything here after that."
      icon={BuildingStorefrontIcon}
      title="No product yet"
    />
  );
}
