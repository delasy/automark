"use client";

import { ProductSettingsPage } from "../product/ProductSettingsPage";
import { CompetitorsForm } from "./CompetitorsForm";
import { CompetitorsSkeleton } from "./CompetitorsSkeleton";

export function CompetitorsPage() {
  return (
    <ProductSettingsPage skeleton={<CompetitorsSkeleton />} title="Competitors">
      {(section) => <CompetitorsForm {...section} />}
    </ProductSettingsPage>
  );
}
