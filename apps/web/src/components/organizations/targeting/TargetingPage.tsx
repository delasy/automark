"use client";

import { ProductSettingsPage } from "../product/ProductSettingsPage";
import { TargetingPageForm } from "./TargetingPageForm";
import { TargetingSkeleton } from "./TargetingSkeleton";

export function TargetingPage() {
  return (
    <ProductSettingsPage skeleton={<TargetingSkeleton />} title="Targeting">
      {(section) => <TargetingPageForm {...section} />}
    </ProductSettingsPage>
  );
}
