"use client";

import { ProductSettingsPage } from "../product/ProductSettingsPage";
import { GoalsForm } from "./GoalsForm";
import { GoalsSkeleton } from "./GoalsSkeleton";

export function GoalsPage() {
  return (
    <ProductSettingsPage skeleton={<GoalsSkeleton />} title="Goals">
      {(section) => <GoalsForm {...section} />}
    </ProductSettingsPage>
  );
}
