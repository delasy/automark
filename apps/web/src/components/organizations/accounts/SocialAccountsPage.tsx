"use client";

import { ProductSettingsPage } from "../product/ProductSettingsPage";
import { SocialAccountsForm } from "./SocialAccountsForm";
import { SocialAccountsSkeleton } from "./SocialAccountsSkeleton";

export function SocialAccountsPage() {
  return (
    <ProductSettingsPage skeleton={<SocialAccountsSkeleton />} title="Social accounts">
      {(section) => <SocialAccountsForm {...section} />}
    </ProductSettingsPage>
  );
}
