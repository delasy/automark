"use client";

import { ProductSettingsPage } from "../product/ProductSettingsPage";
import { SignalsForm } from "./SignalsForm";
import { SignalsSkeleton } from "./SignalsSkeleton";

export function SignalsPage() {
  return (
    <ProductSettingsPage skeleton={<SignalsSkeleton />} title="Signals and keywords">
      {(section) => <SignalsForm {...section} />}
    </ProductSettingsPage>
  );
}
