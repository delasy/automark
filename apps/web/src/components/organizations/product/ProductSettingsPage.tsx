"use client";

import type { ProductDto } from "@huglead/shared/dtos";
import { Fragment, type ReactNode } from "react";
import { useOrganizationProduct } from "../../../hooks/useOrganizationProduct";
import { canManageOrganization } from "../../../lib/organization-permissions";
import { useActiveOrganization } from "../../../providers/ActiveOrganizationProvider";
import { LoadErrorRetry } from "../../LoadErrorRetry";
import { Note } from "../../Note";
import { AppPage } from "../../shell/AppPage";
import { ProductBuildingState } from "./ProductBuildingState";
import { ProductMissingEmptyState } from "./ProductMissingEmptyState";
import { SetupDelayed } from "./SetupDelayed";

export interface ProductSection {
  canManage: boolean;
  isLapsed: boolean;
  organizationId: string;
  product: ProductDto;
}

interface ProductSettingsPageProps {
  children: (section: ProductSection) => ReactNode;
  skeleton: ReactNode;
  title: string;
  titleInfo?: ReactNode;
}

export function ProductSettingsPage({
  children,
  skeleton,
  title,
  titleInfo,
}: Readonly<ProductSettingsPageProps>) {
  const { accessState, id, slug, viewerRole } = useActiveOrganization();
  const { data: product, isPending, refetch } = useOrganizationProduct(id);
  const canManage = canManageOrganization(viewerRole);
  const isLapsed = accessState !== "normal";

  if (isPending) {
    return (
      <AppPage capped title={title} titleInfo={titleInfo}>
        {skeleton}
      </AppPage>
    );
  }

  if (product === undefined) {
    return (
      <AppPage capped title={title} titleInfo={titleInfo}>
        <LoadErrorRetry message="We couldn't load this page." onRetry={() => void refetch()} />
      </AppPage>
    );
  }

  if (product === null) {
    return (
      <AppPage capped title={title} titleInfo={titleInfo}>
        <ProductMissingEmptyState organizationSlug={slug} />
      </AppPage>
    );
  }

  if (product.status === "building") {
    return (
      <AppPage capped title={title} titleInfo={titleInfo}>
        {product.isSetupDelayed ? <SetupDelayed as="page" /> : <ProductBuildingState />}
      </AppPage>
    );
  }

  return (
    <AppPage capped title={title} titleInfo={titleInfo}>
      <div className="flex flex-col gap-3.5">
        {canManage ? null : (
          <Note tone="neutral">Only owners and admins can change these settings.</Note>
        )}
        {isLapsed ? (
          <Note tone="neutral">
            Changes are kept here and start when your plan is active again.
          </Note>
        ) : null}
        <Fragment key={id}>
          {children({ canManage, isLapsed, organizationId: id, product })}
        </Fragment>
      </div>
    </AppPage>
  );
}
