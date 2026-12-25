"use client";

import { ProductSettingsPage } from "../product/ProductSettingsPage";
import { CompanyProfileForm } from "./CompanyProfileForm";
import { CompanyProfileSkeleton } from "./CompanyProfileSkeleton";

export function CompanyProfilePage() {
  return (
    <ProductSettingsPage skeleton={<CompanyProfileSkeleton />} title="Company profile">
      {(section) => <CompanyProfileForm {...section} />}
    </ProductSettingsPage>
  );
}
