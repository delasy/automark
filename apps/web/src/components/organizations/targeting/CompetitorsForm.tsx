"use client";

import { useTargetingSettings } from "../../../hooks/useTargetingSettings";
import type { ProductSection } from "../product/ProductSettingsPage";
import { CompetitorsField } from "./CompetitorsField";
import { SingleFieldSection } from "./SingleFieldSection";
import { TargetingFormFrame } from "./TargetingFormFrame";

const FIELDS = ["competitors"] as const;

export function CompetitorsForm(section: Readonly<ProductSection>) {
  const { canManage, isLapsed, organizationId, product } = section;
  const settings = useTargetingSettings({ ...section, fields: FIELDS });
  const { targeting } = settings;
  const hasXAccount = targeting.values.competitors.some(({ xHandle }) => xHandle !== null);

  return (
    <TargetingFormFrame canManage={canManage} settings={settings}>
      <SingleFieldSection
        description={
          hasXAccount
            ? "Huglead looks for buyers among the people who engage with them on LinkedIn, and on X where it knows their account."
            : "Huglead looks for buyers among the people who engage with them on LinkedIn."
        }
        title="Who to watch"
      >
        <CompetitorsField
          canSearch={!isLapsed}
          organizationId={organizationId}
          product={product}
          targeting={targeting}
        />
      </SingleFieldSection>
    </TargetingFormFrame>
  );
}
